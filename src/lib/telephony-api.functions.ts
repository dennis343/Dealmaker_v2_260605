// Server functions for telephony API integration (Placetel, sipgate, Twilio, generic).
import { createServerFn } from "@tanstack/react-start";
import { requireAal2 } from "@/lib/aal2-guard";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { z } from "zod";
import { encryptSecret, decryptSecret } from "@/lib/mail-crypto.server";
import { auditLog } from "@/lib/audit.server";
import { reasonForFailedStatus } from "@/lib/telephony-state-machine";

const requireTelephonyAdmin = requirePermission("manage_system_settings");


// Hilfsfunktion: Lifecycle-Event in `telephony_call_events` schreiben.
// Wird sowohl beim Auslösen als auch nach der Provider-Antwort verwendet, damit
// die Outreach-Timeline jeden Schritt zeigt.
async function logCallEvent(opts: {
  organizationId: string;
  telephonyCallId?: string | null;
  providerCallId?: string | null;
  provider?: string | null;
  eventType: string;
  state?: string | null;
  stateReason?: string | null;
  direction?: string | null;
  endpoint?: string | null;
  statusCode?: number | null;
  message?: string | null;
  rawPayload?: any;
}) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("telephony_call_events" as any).insert({
      organization_id: opts.organizationId,
      telephony_call_id: opts.telephonyCallId ?? null,
      provider_call_id: opts.providerCallId ?? null,
      provider: opts.provider ?? null,
      event_type: opts.eventType,
      state: opts.state ?? null,
      state_reason: opts.stateReason ?? null,
      direction: opts.direction ?? null,
      endpoint: opts.endpoint ?? null,
      status_code: opts.statusCode ?? null,
      message: opts.message ?? null,
      raw_payload: opts.rawPayload ?? null,
    } as any);
  } catch (e) {
    // best-effort: nie den eigentlichen Anruf wegen Telemetrie scheitern lassen.
    console.warn("logCallEvent failed", e);
  }
}

async function decryptCfg<T extends { api_token?: string | null; api_username?: string | null; api_password?: string | null; api_token_encrypted?: string | null; api_username_encrypted?: string | null; api_password_encrypted?: string | null; }>(cfg: T): Promise<T & { api_token: string | null; api_username: string | null; api_password: string | null }> {
  const [tok, usr, pwd] = await Promise.all([
    cfg.api_token_encrypted ? decryptSecret(cfg.api_token_encrypted) : Promise.resolve(cfg.api_token ?? null),
    cfg.api_username_encrypted ? decryptSecret(cfg.api_username_encrypted) : Promise.resolve(cfg.api_username ?? null),
    cfg.api_password_encrypted ? decryptSecret(cfg.api_password_encrypted) : Promise.resolve(cfg.api_password ?? null),
  ]);
  return { ...cfg, api_token: tok, api_username: usr, api_password: pwd };
}

type Provider = "placetel" | "sipgate" | "twilio" | "generic";

type ProviderCallResult = {
  provider_call_id?: string;
  ok: boolean;
  status: number;
  raw: any;
  request: { method: string; url: string; auth: string; body?: any };
};

function normalizeE164(input: string): string {
  return input.replace(/[^\d+]/g, "");
}

async function placeProviderCall(opts: {
  provider: Provider;
  api_base_url?: string | null;
  api_token?: string | null;
  api_username?: string | null;
  api_password?: string | null;
  from?: string | null;
  to: string;
}): Promise<ProviderCallResult> {
  const { provider, api_base_url, api_token, api_username, api_password, from, to } = opts;
  const toN = normalizeE164(to);

  if (provider === "placetel") {
    // Placetel REST v2 Click-to-Dial.
    // API expects the SIP user id (sipuid) and target number, not generic from/to fields.
    const base = api_base_url?.replace(/\/$/, "") || "https://api.placetel.de/v2";
    const url = `${base}/calls`;
    const body = { sipuid: from, target: toN };
    if (!from) {
      return { ok: false, status: 400, raw: { error: "Placetel SIP-User/Nebenstelle fehlt" }, request: { method: "POST", url, auth: "Bearer <API-Token>", body } };
    }
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${api_token ?? ""}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    const text = await resp.text();
    let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return {
      ok: resp.ok,
      status: resp.status,
      provider_call_id: json?.id ?? json?.call_id ?? json?.uuid ?? undefined,
      raw: json,
      request: { method: "POST", url, auth: "Bearer <API-Token>", body },
    };
  }

  if (provider === "twilio" && api_username && api_password) {
    // Twilio: POST /Calls.json with basic auth
    const accountSid = api_username;
    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`;
    const body = new URLSearchParams({ From: from ?? "", To: toN, Url: "http://demo.twilio.com/docs/voice.xml" });
    const auth = btoa(`${api_username}:${api_password}`);
    const resp = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const text = await resp.text();
    let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { ok: resp.ok, status: resp.status, provider_call_id: json?.sid, raw: json, request: { method: "POST", url, auth: "Basic <Account SID:Auth Token>", body: Object.fromEntries(body) } };
  }

  // Generic / sipgate: POST {to, from} with Bearer to api_base_url
  if (api_base_url) {
    const body = { from: from ?? null, to: toN };
    const resp = await fetch(api_base_url, {
      method: "POST",
      headers: {
        Authorization: api_token ? `Bearer ${api_token}` : "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const text = await resp.text();
    let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { ok: resp.ok, status: resp.status, provider_call_id: json?.id ?? json?.sessionId, raw: json, request: { method: "POST", url: api_base_url, auth: api_token ? "Bearer <API-Token>" : "none", body } };
  }

  return { ok: false, status: 0, raw: { error: "Keine API-URL konfiguriert" }, request: { method: "POST", url: "", auth: "none" } };
}

// ============ Server functions ============

const SaveSchema = z.object({
  provider: z.enum(["placetel", "sipgate", "twilio", "generic"]),
  display_name: z.string().max(120).optional().nullable(),
  is_active: z.boolean().optional(),
  api_base_url: z.string().max(500).optional().nullable(),
  api_token: z.string().max(2000).optional().nullable(),
  api_username: z.string().max(200).optional().nullable(),
  api_password: z.string().max(500).optional().nullable(),
  default_caller_id: z.string().max(64).optional().nullable(),
  default_from_number: z.string().max(32).optional().nullable(),
  clicktodial_url_template: z.string().max(1000).optional().nullable(),
  central_from_enabled: z.boolean().optional(),
  central_from_number: z.string().max(32).optional().nullable(),
  central_from_label: z.string().max(120).optional().nullable(),
  central_from_caller_id: z.string().max(64).optional().nullable(),
  central_from_allow_user_override: z.boolean().optional(),
});

export const saveTelephonyIntegration = createServerFn({ method: "POST" })
  .middleware([requireTelephonyAdmin, requireAal2])
  .inputValidator((d: z.infer<typeof SaveSchema>) => SaveSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: m } = await supabase.from("organization_members")
      .select("organization_id, roles!inner(permissions)")
      .eq("user_id", userId).maybeSingle();
    if (!m) throw new Error("Kein Org-Mitglied");
    const orgId = m.organization_id;

    const { data: existing } = await supabase.from("telephony_integrations")
      .select("id").eq("organization_id", orgId).maybeSingle();

    // Encrypt secrets — store ciphertext in *_encrypted, null out plaintext columns.
    const { api_token, api_username, api_password, ...rest } = data;
    const enc: Record<string, unknown> = {};
    if (api_token !== undefined) {
      enc.api_token = null;
      enc.api_token_encrypted = api_token ? await encryptSecret(api_token) : null;
    }
    if (api_username !== undefined) {
      enc.api_username = null;
      enc.api_username_encrypted = api_username ? await encryptSecret(api_username) : null;
    }
    if (api_password !== undefined) {
      enc.api_password = null;
      enc.api_password_encrypted = api_password ? await encryptSecret(api_password) : null;
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (existing) {
      const { error } = await supabaseAdmin.from("telephony_integrations")
        .update({ ...rest, ...enc, updated_by: userId }).eq("id", existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin.from("telephony_integrations")
        .insert({ ...rest, ...enc, organization_id: orgId, created_by: userId, updated_by: userId });
      if (error) throw new Error(error.message);
    }
    await auditLog({
      organizationId: orgId,
      actorUserId: userId,
      action: existing ? "telephony_integration.update" : "telephony_integration.create",
      entityType: "telephony_integration",
      entityId: existing?.id ?? null,
      newValues: {
        provider: rest.provider,
        is_active: rest.is_active,
        api_base_url: rest.api_base_url,
        secrets_changed: {
          api_token: api_token !== undefined,
          api_username: api_username !== undefined,
          api_password: api_password !== undefined,
        },
      },
    });
    return { ok: true };
  });

export const testTelephonyConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: m } = await supabase.from("organization_members")
      .select("organization_id").eq("user_id", userId).maybeSingle();
    if (!m) throw new Error("Kein Org-Mitglied");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cfgRaw } = await supabaseAdmin.from("telephony_integrations")
      .select("*").eq("organization_id", m.organization_id).maybeSingle();
    if (!cfgRaw) throw new Error("Keine Telefonie-Integration konfiguriert");
    const cfg = await decryptCfg(cfgRaw as any);

    let ok = false; let message = "";
    const steps: Array<{ endpoint: string; status: number; ok: boolean; message: string }> = [];
    try {
      if (cfg.provider === "placetel") {
        // Wir testen das, was der Power Dialer wirklich braucht: gültiges Token + bekannte SIP-UID.
        const base = cfg.api_base_url?.replace(/\/$/, "") || "https://api.placetel.de/v2";
        const headers = { Authorization: `Bearer ${cfg.api_token ?? ""}`, Accept: "application/json" } as const;
        const candidates = ["/sip_users", "/users", "/me"];
        let workingPath: string | null = null;
        let payload: any = null;
        for (const p of candidates) {
          try {
            const r = await fetch(`${base}${p}`, { headers });
            let stepMsg = `HTTP ${r.status}`;
            if (r.ok && !workingPath) {
              workingPath = p;
              try { payload = await r.json(); } catch { payload = null; }
              stepMsg = `HTTP ${r.status} OK`;
            } else if (r.status === 401) {
              stepMsg = `HTTP 401 — Token ungültig`;
            } else if (r.status === 404) {
              stepMsg = `HTTP 404 — Endpoint existiert nicht`;
            }
            steps.push({ endpoint: `GET ${p}`, status: r.status, ok: r.ok, message: stepMsg });
          } catch (e: any) {
            steps.push({ endpoint: `GET ${p}`, status: 0, ok: false, message: e?.message ?? "Netzwerkfehler" });
          }
        }
        ok = !!workingPath;
        const lastStatus = steps[steps.length - 1]?.status ?? 0;
        const sipuid = (cfg.default_caller_id ?? "").trim();
        let sipNote = "";
        if (ok && sipuid && Array.isArray(payload)) {
          const found = payload.some((u: any) =>
            String(u?.sipuid ?? u?.sip_user ?? u?.id ?? u?.uid ?? "").trim() === sipuid,
          );
          sipNote = found ? ` · SIP-UID „${sipuid}" gefunden` : ` · ⚠ SIP-UID „${sipuid}" nicht in /sip_users gefunden`;
          steps.push({
            endpoint: `SIP-UID-Check`,
            status: found ? 200 : 404,
            ok: found,
            message: found ? `SIP-UID „${sipuid}" existiert` : `SIP-UID „${sipuid}" fehlt in /sip_users — ausgehender Anruf wird scheitern`,
          });
        } else if (ok && !sipuid) {
          sipNote = " · ⚠ Kein Standard-SIP-User hinterlegt — ausgehender Anruf wird 400 zurückgeben";
          steps.push({ endpoint: "SIP-UID-Check", status: 400, ok: false, message: "Kein Standard-SIP-User hinterlegt" });
        }
        message = ok
          ? `Placetel OK (${lastStatus}) · GET ${base}${workingPath}${sipNote}`
          : `Placetel API antwortete mit ${lastStatus} · keiner der Test-Endpunkte (/sip_users, /users, /me) lieferte 2xx — Token vermutlich ungültig`;
      } else if (cfg.provider === "twilio" && cfg.api_username && cfg.api_password) {
        const auth = btoa(`${cfg.api_username}:${cfg.api_password}`);
        const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${cfg.api_username}.json`, {
          headers: { Authorization: `Basic ${auth}` },
        });
        ok = r.ok;
        message = ok ? `Twilio OK (${r.status})` : `Twilio antwortete mit ${r.status}`;
        steps.push({ endpoint: `GET /Accounts/${cfg.api_username}.json`, status: r.status, ok: r.ok, message });
      } else if (cfg.provider === "sipgate") {
        const base = cfg.api_base_url?.replace(/\/$/, "") || "https://api.sipgate.com/v2";
        const headers: Record<string, string> = { Accept: "application/json" };
        if (cfg.api_username && cfg.api_password) {
          headers["Authorization"] = `Basic ${btoa(`${cfg.api_username}:${cfg.api_password}`)}`;
        } else if (cfg.api_token) {
          headers["Authorization"] = `Bearer ${cfg.api_token}`;
        }
        const r = await fetch(`${base}/account`, { headers });
        ok = r.ok;
        message = ok ? `sipgate OK (${r.status})` : `sipgate antwortete mit ${r.status}`;
        steps.push({ endpoint: `GET /account`, status: r.status, ok: r.ok, message });
      } else if (cfg.api_base_url) {
        const headers: Record<string, string> = { Accept: "application/json" };
        if (cfg.api_token) headers["Authorization"] = `Bearer ${cfg.api_token}`;
        else if (cfg.api_username && cfg.api_password) headers["Authorization"] = `Basic ${btoa(`${cfg.api_username}:${cfg.api_password}`)}`;
        const r = await fetch(cfg.api_base_url, { method: "GET", headers });
        ok = r.status < 500;
        message = `Generischer Endpoint antwortete mit ${r.status}`;
        steps.push({ endpoint: `GET ${cfg.api_base_url}`, status: r.status, ok, message });
      } else {
        message = "Keine prüfbare URL konfiguriert";
      }
    } catch (e: any) {
      message = e?.message ?? "Netzwerkfehler";
    }

    await supabase.from("telephony_integrations").update({
      last_test_at: new Date().toISOString(),
      last_test_ok: ok,
      last_test_message: message,
    }).eq("id", cfg.id);

    return { ok, message, steps };
  });


const InitSchema = z.object({
  case_id: z.string().uuid().optional().nullable(),
  contact_id: z.string().uuid().optional().nullable(),
  contact_row_id: z.string().uuid().optional().nullable(),
  campaign_id: z.string().uuid().optional().nullable(),
  to_number: z.string().min(3).max(40),
  use_central_from: z.boolean().optional(),
});

export const initiateTelephonyCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof InitSchema>) => InitSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: m } = await supabase.from("organization_members")
      .select("organization_id").eq("user_id", userId).maybeSingle();
    if (!m) throw new Error("Kein Org-Mitglied");
    const orgId = m.organization_id;

    // Use admin client to read integration secrets (bypasses select policy that requires admin perm)
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cfgRaw } = await supabaseAdmin.from("telephony_integrations")
      .select("*").eq("organization_id", orgId).maybeSingle();
    if (!cfgRaw || !cfgRaw.is_active) throw new Error("Telefonie-Integration nicht aktiv");
    const cfg = await decryptCfg(cfgRaw as any);

    // Bestimme Absender: zentrale Nummer (falls aktiviert + erlaubt + angefragt) oder Standard.
    const wantsCentral = !!data.use_central_from;
    const centralAvailable =
      !!cfg.central_from_enabled && !!cfg.central_from_number && !!cfg.central_from_allow_user_override;
    const useCentral = wantsCentral && centralAvailable;
    if (wantsCentral && !centralAvailable) {
      throw new Error("Zentrale Absendernummer ist nicht verfügbar oder Vertriebler dürfen sie nicht nutzen.");
    }
    const fromNumber = useCentral ? cfg.central_from_number : (cfg.default_from_number ?? null);

    // Per-Nutzer-SIP-UID/Extension aus user_connections bevorzugen (Placetel sipuid),
    // sonst Org-Default. Bei zentraler Absendernummer wird die zentrale Caller-ID genutzt.
    const { data: uc } = await supabaseAdmin
      .from("user_connections")
      .select("telephony_extension")
      .eq("user_id", userId)
      .maybeSingle();
    const userExt = (uc?.telephony_extension ?? "").trim() || null;

    const callerExt = useCentral
      ? (cfg.central_from_caller_id ?? cfg.default_caller_id ?? null)
      : (userExt ?? cfg.default_caller_id ?? null);

    const result = await placeProviderCall({
      provider: cfg.provider as Provider,
      api_base_url: cfg.api_base_url,
      api_token: cfg.api_token,
      api_username: cfg.api_username,
      api_password: cfg.api_password,
      from: cfg.provider === "placetel" ? callerExt : (callerExt ?? fromNumber),
      to: data.to_number,
    });

    // Sprechende Fehler-Codes — pro Endpoint + Statuscode.
    const endpointLabel = `${result.request.method} ${result.request.url}`;
    let code: string | null = null;
    let suggestedAction: string | null = null;
    if (!result.ok) {
      if (result.status === 401) {
        code = cfg.provider === "placetel" ? "placetel_unauthorized" : "provider_unauthorized";
        suggestedAction = "API-Token in Administration → Telefonie neu eintragen.";
      } else if (result.status === 404) {
        code = cfg.provider === "placetel" ? "placetel_endpoint_not_found" : "provider_error_404";
        suggestedAction = "Basis-URL (z. B. https://api.placetel.de/v2) oder SIP-UID in der Telefonie-Konfiguration prüfen.";
      } else if (result.status === 400) {
        if (cfg.provider === "placetel" && !callerExt) {
          code = "placetel_sip_uid_missing";
          suggestedAction = "Standard-SIP-User (sipuid) in der Telefonie-Konfiguration hinterlegen.";
        } else {
          code = "provider_bad_request";
          suggestedAction = result.raw?.error ? `Provider meldet: ${result.raw.error}` : "Request-Payload prüfen.";
        }
      } else if (result.status === 403) {
        code = "provider_forbidden";
        suggestedAction = "Token-Rechte / Org-Berechtigung beim Provider prüfen.";
      } else if (result.status >= 500) {
        code = `provider_server_error_${result.status}`;
        suggestedAction = "Provider-Statusseite prüfen und in 1–2 Minuten erneut versuchen.";
      } else {
        code = `provider_error_${result.status}`;
        suggestedAction = "Provider-Antwort prüfen (siehe Debug-Timeline).";
      }
    }

    const initialState = result.ok ? "awaiting_sip_accept" : "failed";
    const stateReason = result.ok ? null : reasonForFailedStatus(result.status, code);

    const { data: row, error } = await supabaseAdmin.from("telephony_calls").insert({
      organization_id: orgId,
      provider: cfg.provider,
      provider_call_id: result.provider_call_id ?? null,
      direction: "outbound",
      status: result.ok ? "initiated" : "failed",
      state: initialState,
      state_reason: stateReason,
      last_event_at: new Date().toISOString(),
      from_number: fromNumber,
      caller_extension: callerExt,
      to_number: data.to_number,
      to_number_normalized: normalizeE164(data.to_number),
      user_id: userId,
      case_id: data.case_id ?? null,
      contact_id: data.contact_id ?? null,
      contact_row_id: data.contact_row_id ?? null,
      campaign_id: data.campaign_id ?? null,
      raw_payload: useCentral
        ? { ...result.raw, _from_source: "central_org_number", _request: result.request }
        : { ...result.raw, _request: result.request },
      hangup_cause: result.ok ? null : `init_failed_${result.status}`,
    }).select("*").single();
    if (error) throw new Error(error.message);

    // Lifecycle-Events schreiben (Anruf getriggert + Provider-Antwort).
    await logCallEvent({
      organizationId: orgId,
      telephonyCallId: row.id,
      providerCallId: result.provider_call_id ?? null,
      provider: cfg.provider,
      eventType: "outreach.triggered",
      state: "initiated",
      direction: "internal",
      endpoint: endpointLabel,
      message: `Outreach-Anruf an ${data.to_number} ausgelöst${callerExt ? ` (SIP-UID ${callerExt})` : ""}`,
      rawPayload: { request: result.request, use_central_from: useCentral },
    });
    await logCallEvent({
      organizationId: orgId,
      telephonyCallId: row.id,
      providerCallId: result.provider_call_id ?? null,
      provider: cfg.provider,
      eventType: result.ok ? "provider.response" : "provider.error",
      state: initialState,
      stateReason: stateReason,
      direction: "internal",
      endpoint: endpointLabel,
      statusCode: result.status,
      message: result.ok
        ? `Provider hat ${result.status} geliefert — wartet auf SIP-Annahme.`
        : `${endpointLabel} → ${result.status}. ${stateReason ?? ""}${suggestedAction ? ` Empfehlung: ${suggestedAction}` : ""}`,
      rawPayload: result.raw,
    });

    return {
      ok: result.ok,
      telephony_call: row,
      provider: cfg.provider,
      status: result.status,
      code,
      debug: {
        endpoint: result.request.url,
        method: result.request.method,
        auth: result.request.auth,
        payload: result.request.body ?? null,
        sipuid: cfg.provider === "placetel" ? callerExt : null,
        token_present: !!cfg.api_token,
        token_length: cfg.api_token?.length ?? 0,
        token_prefix: cfg.api_token ? cfg.api_token.slice(0, 4) : null,
        suggestedAction,
      },
      message: result.ok
        ? (useCentral ? "Anruf über zentrale Nummer gestartet" : "Anruf gestartet")
        : `${cfg.provider === "placetel" ? "Placetel" : "Provider"} ${endpointLabel} → ${result.status}. ${suggestedAction ?? ""}`.trim(),
      used_central_from: useCentral,
    };
  });


export const getTelephonyWebhookUrl = createServerFn({ method: "GET" })
  .middleware([requireTelephonyAdmin, requireAal2])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: m } = await supabase.from("organization_members")
      .select("organization_id").eq("user_id", userId).maybeSingle();
    if (!m) return { url: null, secret: null };
    const { data: cfg } = await supabase.from("telephony_integrations")
      .select("organization_id, webhook_secret_encrypted, webhook_last_event_at, webhook_last_error")
      .eq("organization_id", m.organization_id).maybeSingle();
    if (!cfg) return { url: null, secret: null };
    const plain = (await decryptSecret(cfg.webhook_secret_encrypted)) ?? null;
    // Klartext-Secret NIE im Listing zurückgeben — nur maskierte Anzeige.
    // Wer rotieren will, muss explizit eine Rotate-Action triggern.
    const masked = plain ? `••••${plain.slice(-4)}` : null;
    return {
      url: `/api/public/telephony/${cfg.organization_id}/webhook`,
      secret: masked,
      secret_set: !!plain,
      last_event_at: cfg.webhook_last_event_at,
      last_error: cfg.webhook_last_error,
    };
  });

// Liest die zentrale Org-Absendernummer für jeden Vertriebler (ohne Admin-Rechte).
// Liefert NUR sichere Felder — keine API-Tokens / Secrets.
export const getOrgCentralFromNumber = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context as any;
    const { data, error } = await supabase.rpc("get_org_central_from_number");
    if (error) {
      return { available: false, enabled: false, number: null, label: null, allow_override: false, provider: null, is_active: false };
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return { available: false, enabled: false, number: null, label: null, allow_override: false, provider: null, is_active: false };
    const enabled = !!row.central_from_enabled && !!row.central_from_number;
    const allowOverride = !!row.central_from_allow_user_override;
    const apiActive = !!row.is_active;
    return {
      available: enabled && allowOverride && apiActive,
      enabled,
      number: row.central_from_number ?? null,
      label: row.central_from_label ?? null,
      allow_override: allowOverride,
      provider: row.provider ?? null,
      is_active: apiActive,
    };
  });

// ============ Hangup ============

async function hangupProviderCall(opts: {
  provider: Provider;
  api_base_url?: string | null;
  api_token?: string | null;
  api_username?: string | null;
  api_password?: string | null;
  provider_call_id: string;
}): Promise<{ ok: boolean; status: number; raw: any }> {
  const { provider, api_base_url, api_token, api_username, api_password, provider_call_id } = opts;

  if (provider === "placetel") {
    // Placetel REST v2: DELETE /calls/:id beendet einen aktiven Anruf.
    const base = api_base_url?.replace(/\/$/, "") || "https://api.placetel.de/v2";
    const resp = await fetch(`${base}/calls/${encodeURIComponent(provider_call_id)}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${api_token ?? ""}`,
        Accept: "application/json",
      },
    });
    const text = await resp.text();
    let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    // Placetel antwortet bei bereits beendetem Call mit 404/409 — werten wir als "schon beendet" = ok.
    const ok = resp.ok || resp.status === 404 || resp.status === 409;
    return { ok, status: resp.status, raw: json };
  }

  if (provider === "twilio" && api_username && api_password) {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${api_username}/Calls/${encodeURIComponent(provider_call_id)}.json`;
    const auth = btoa(`${api_username}:${api_password}`);
    const resp = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ Status: "completed" }).toString(),
    });
    const text = await resp.text();
    let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { ok: resp.ok || resp.status === 404, status: resp.status, raw: json };
  }

  if (provider === "sipgate") {
    // sipgate REST v2: DELETE /sessions/calls/:id
    const base = api_base_url?.replace(/\/$/, "") || "https://api.sipgate.com/v2";
    const headers: Record<string, string> = { Accept: "application/json" };
    if (api_username && api_password) headers["Authorization"] = `Basic ${btoa(`${api_username}:${api_password}`)}`;
    else if (api_token) headers["Authorization"] = `Bearer ${api_token}`;
    const resp = await fetch(`${base}/sessions/calls/${encodeURIComponent(provider_call_id)}`, {
      method: "DELETE",
      headers,
    });
    const text = await resp.text();
    let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { ok: resp.ok || resp.status === 404, status: resp.status, raw: json };
  }

  if (api_base_url) {
    // Generischer Endpoint: DELETE {base}/{id}
    const base = api_base_url.replace(/\/$/, "");
    const headers: Record<string, string> = { Accept: "application/json" };
    if (api_token) headers["Authorization"] = `Bearer ${api_token}`;
    else if (api_username && api_password) headers["Authorization"] = `Basic ${btoa(`${api_username}:${api_password}`)}`;
    const resp = await fetch(`${base}/${encodeURIComponent(provider_call_id)}`, { method: "DELETE", headers });
    const text = await resp.text();
    let json: any = null; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { ok: resp.ok || resp.status === 404, status: resp.status, raw: json };
  }

  return { ok: false, status: 0, raw: { error: "Keine API-URL konfiguriert" } };
}

const HangupSchema = z.object({
  telephony_call_id: z.string().uuid(),
  reason: z.string().max(120).optional().nullable(),
});

export const hangupTelephonyCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof HangupSchema>) => HangupSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: m } = await supabase.from("organization_members")
      .select("organization_id").eq("user_id", userId).maybeSingle();
    if (!m) throw new Error("Kein Org-Mitglied");
    const orgId = m.organization_id;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Bestimme den Telefonie-Call — strikte ID-basierte Auflösung, Org-scoped.
    const { data: row } = await supabaseAdmin.from("telephony_calls")
      .select("*").eq("id", data.telephony_call_id).eq("organization_id", orgId).maybeSingle();

    if (!row) {
      return {
        ok: false,
        terminated_remotely: false,
        message: "Anruf nicht gefunden oder nicht in dieser Organisation.",
      };
    }


    if (row.status === "ended" || row.status === "failed" || row.ended_at) {
      return { ok: true, terminated_remotely: false, message: "Anruf ist bereits beendet." };
    }

    if (!row.provider_call_id) {
      // API-Call wurde gestartet, aber Anbieter hat noch keine Call-ID geliefert (kein Webhook).
      await supabaseAdmin.from("telephony_calls").update({
        status: "ended",
        ended_at: new Date().toISOString(),
        hangup_cause: data.reason ?? "user_hangup_local",
        hangup_by: "user",
      }).eq("id", row.id);
      return {
        ok: true,
        terminated_remotely: false,
        message: "Lokal beendet — Anbieter hatte noch keine Call-ID geliefert.",
      };
    }

    // 2) Anbieter-Konfig laden
    const { data: cfgRaw } = await supabaseAdmin.from("telephony_integrations")
      .select("*").eq("organization_id", orgId).maybeSingle();
    if (!cfgRaw) throw new Error("Telefonie-Integration nicht gefunden");
    const cfg = await decryptCfg(cfgRaw as any);

    // 3) Remote-Hangup
    const result = await hangupProviderCall({
      provider: cfg.provider as Provider,
      api_base_url: cfg.api_base_url,
      api_token: cfg.api_token,
      api_username: cfg.api_username,
      api_password: cfg.api_password,
      provider_call_id: row.provider_call_id,
    });

    // 4) DB-Update — wir warten den Webhook nicht ab (Anbieter pingt sonst meist hangup zurück).
    await supabaseAdmin.from("telephony_calls").update({
      status: result.ok ? "ended" : row.status,
      ended_at: result.ok ? new Date().toISOString() : row.ended_at,
      hangup_cause: result.ok ? (data.reason ?? "user_hangup_api") : `hangup_failed_${result.status}`,
      hangup_by: "user",
      raw_payload: { ...((row.raw_payload as Record<string, unknown> | null) ?? {}), hangup_response: result.raw },
    }).eq("id", row.id);

    return {
      ok: result.ok,
      terminated_remotely: result.ok,
      provider: cfg.provider,
      provider_status: result.status,
      message: result.ok
        ? `Anruf bei ${cfg.provider} beendet (HTTP ${result.status}).`
        : `Anbieter konnte den Call nicht beenden (HTTP ${result.status}).`,
    };
  });

// ============ Timeline ============
const TimelineSchema = z.object({
  telephony_call_id: z.string().uuid(),
});

export const getCallTimeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof TimelineSchema>) => TimelineSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: m } = await supabase.from("organization_members")
      .select("organization_id").eq("user_id", userId).maybeSingle();
    if (!m) throw new Error("Kein Org-Mitglied");
    const orgId = m.organization_id;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: call } = await supabaseAdmin
      .from("telephony_calls")
      .select("*")
      .eq("id", data.telephony_call_id)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (!call) throw new Error("Anruf nicht gefunden");

    // 1) Lifecycle-Events (telephony_call_events) — bevorzugt per FK,
    //    Fallback per provider_call_id (Webhook kann vor Update eintreffen).
    let lifecycleQuery = supabaseAdmin
      .from("telephony_call_events" as any)
      .select("*")
      .eq("organization_id", orgId)
      .order("occurred_at", { ascending: true });
    lifecycleQuery = call.provider_call_id
      ? lifecycleQuery.or(`telephony_call_id.eq.${call.id},provider_call_id.eq.${call.provider_call_id}`)
      : lifecycleQuery.eq("telephony_call_id", call.id);
    const { data: lifecycle } = await lifecycleQuery;

    // 2) Rohe Webhook-Events (Backup, falls eingehende Events noch nicht in
    //    telephony_call_events gespiegelt sind).
    let webhooks: any[] = [];
    if (call.provider_call_id) {
      const { data } = await supabaseAdmin
        .from("telephony_webhook_events" as any)
        .select("*")
        .eq("organization_id", orgId)
        .eq("provider_call_id", call.provider_call_id)
        .order("received_at", { ascending: true });
      webhooks = (data as any[]) ?? [];
    }

    return {
      call,
      events: lifecycle ?? [],
      webhooks,
    };
  });
