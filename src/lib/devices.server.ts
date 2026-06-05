import { supabaseAdmin } from "@/integrations/supabase/client.server";

export function friendlyDeviceError(error: any) {
  const message = String(error?.message ?? error ?? "");
  if (message.includes("device_limit_reached")) return "Maximal 3 aktive Geräte pro Nutzer.";
  if (message.includes("target_not_in_organization")) {
    return "Zielnutzer ist nicht aktiv in deiner Organisation.";
  }
  if (message.includes("pairing_expired") || message.includes("code_expired")) {
    return "Code abgelaufen. Bitte einen neuen QR-Code erzeugen.";
  }
  if (message.includes("pairing_already_completed") || message.includes("code_already_used")) {
    return "Code wurde bereits verwendet.";
  }
  if (message.includes("invalid_pairing_token") || message.includes("invalid_code")) {
    return "Ungültiger Kopplungscode.";
  }
  if (message.includes("forbidden")) return "Keine Berechtigung für dieses Gerät.";
  if (message.includes("no_active_organization")) return "Kein aktiver Organisationszugriff.";
  if (message.includes("not_authenticated")) return "Sitzung abgelaufen. Bitte erneut anmelden.";
  return message || "Die Gerätekopplung ist fehlgeschlagen.";
}

export async function throwDeviceRpcError(scope: string, error: any): Promise<never> {
  console.error(`${scope} failed:`, error);
  throw new Error(friendlyDeviceError(error));
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin);
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Hex(value: string): Promise<string> {
  const enc = new TextEncoder().encode(value);
  const buf = await crypto.subtle.digest("SHA-256", enc);
  const bytes = new Uint8Array(buf);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

function genPairingToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return "pair_" + toBase64Url(bytes);
}

function genManualCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const n = buf[0] % 1_000_000;
  return n.toString().padStart(6, "0");
}

export async function createDevicePairingSession(input: {
  actorId: string;
  targetId?: string;
  deviceNameHint?: string;
}) {
  const actorId = input.actorId;
  const targetId = input.targetId ?? actorId;

  const { data: actorMember, error: actorErr } = await supabaseAdmin
    .from("organization_members")
    .select("organization_id, role_id, status, created_at")
    .eq("user_id", actorId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (actorErr) {
    console.error("create-device-pairing-session: load actor failed", actorErr);
    throw new Error("Organisationszugriff konnte nicht geladen werden.");
  }
  if (!actorMember?.organization_id) {
    throw new Error("Kein aktiver Organisationszugriff.");
  }
  const orgId = actorMember.organization_id as string;

  let perms: string[] = [];
  if (actorMember.role_id) {
    const { data: role } = await supabaseAdmin
      .from("roles")
      .select("permissions, name")
      .eq("id", actorMember.role_id)
      .maybeSingle();
    const raw = (role as any)?.permissions;
    if (Array.isArray(raw)) perms = raw.map((p) => String(p));
    if ((role as any)?.name === "Super Admin" && !perms.includes("all")) perms.push("all");
  }
  const isAdmin = perms.includes("all") || perms.includes("manage_users");

  if (targetId !== actorId) {
    if (!isAdmin) {
      throw new Error("Keine Berechtigung, ein Gerät für diesen Nutzer zu koppeln.");
    }
    const { data: targetMember, error: targetErr } = await supabaseAdmin
      .from("organization_members")
      .select("user_id, status")
      .eq("user_id", targetId)
      .eq("organization_id", orgId)
      .eq("status", "active")
      .maybeSingle();
    if (targetErr) {
      console.error("create-device-pairing-session: load target failed", targetErr);
      throw new Error("Zielnutzer konnte nicht geladen werden.");
    }
    if (!targetMember?.user_id) {
      throw new Error("Zielnutzer ist nicht aktiv in deiner Organisation.");
    }
  }

  const { count: activeCount, error: countErr } = await supabaseAdmin
    .from("paired_devices")
    .select("id", { head: true, count: "exact" })
    .eq("user_id", targetId)
    .eq("status", "active");
  if (countErr) {
    console.error("create-device-pairing-session: count failed", countErr);
    throw new Error("Bestehende Geräte konnten nicht geprüft werden.");
  }
  if ((activeCount ?? 0) >= 3) {
    throw new Error("Maximal 3 aktive Geräte pro Nutzer.");
  }

  const token = genPairingToken();
  const manualCode = genManualCode();
  const tokenHash = await sha256Hex(token);
  const manualCodeHash = await sha256Hex(manualCode);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const label = (input.deviceNameHint ?? "").trim().slice(0, 100) || null;

  const { data: inserted, error: insertErr } = await supabaseAdmin
    .from("device_pairing_sessions")
    .insert({
      organization_id: orgId,
      created_by: actorId,
      target_user_id: targetId,
      device_label: label,
      pairing_token_hash: tokenHash,
      manual_code_hash: manualCodeHash,
      expires_at: expiresAt,
      status: "pending",
    })
    .select("id, expires_at")
    .single();

  if (insertErr || !inserted?.id) {
    console.error("create-device-pairing-session: insert failed", insertErr);
    throw new Error(
      insertErr?.message
        ? `Pairing-Session konnte nicht angelegt werden: ${insertErr.message}`
        : "Pairing-Session konnte nicht angelegt werden.",
    );
  }

  return {
    success: true,
    pairing_session_id: inserted.id as string,
    pairing_token: token,
    manual_code: manualCode,
    expires_at: inserted.expires_at as string,
    ttl_seconds: 600,
  };
}