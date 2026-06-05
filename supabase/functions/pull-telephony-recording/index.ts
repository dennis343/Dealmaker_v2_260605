// Server-side download of a telephony recording_url and ingestion as
// a regular call_recordings row, then chains transcription.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireServiceRole } from "../_shared/auth.ts";
import { decryptSecret } from "../_shared/mail-crypto.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const unauth = requireServiceRole(req); if (unauth) return unauth;
  try {
    const { telephony_call_id } = await req.json();
    if (!telephony_call_id) return j({ error: "telephony_call_id required" }, 400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: tc, error: tcErr } = await supabase
      .from("telephony_calls").select("*").eq("id", telephony_call_id).single();
    if (tcErr || !tc) return j({ error: "telephony_call not found" }, 404);
    if (!tc.recording_url) return j({ error: "no recording_url" }, 400);

    // Look up provider creds for download auth (Twilio basic, Placetel bearer)
    const { data: cfg } = await supabase
      .from("telephony_integrations").select("*")
      .eq("organization_id", tc.organization_id).maybeSingle();

    const headers: Record<string, string> = {};
    if (cfg) {
      const svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const apiToken = await decryptSecret(cfg.api_token_encrypted, svc);
      const apiUsername = await decryptSecret(cfg.api_username_encrypted, svc);
      const apiPassword = await decryptSecret(cfg.api_password_encrypted, svc);
      if (cfg.provider === "twilio" && apiUsername && apiPassword) {
        headers["Authorization"] = "Basic " + btoa(`${apiUsername}:${apiPassword}`);
      } else if (apiToken) {
        headers["Authorization"] = `Bearer ${apiToken}`;
      }
    }


    // SSRF-Schutz: nur Provider-Hosts erlauben + Private/Link-Local-IPs blocken.
    // cfg.provider bestimmt die Allowlist; ohne cfg verweigern wir den Download.
    const allow = providerHostAllowlist(cfg?.provider);
    const guard = await guardRecordingUrl(tc.recording_url, allow);
    if (guard) return j({ error: guard }, 400);

    const r = await fetch(tc.recording_url, { headers, redirect: "manual" });
    if (r.status >= 300 && r.status < 400) {
      // Manuell folgen, jeden Hop erneut prüfen (max. 3)
      return j({ error: "redirects not allowed for recording downloads" }, 400);
    }
    if (!r.ok) return j({ error: `download failed: ${r.status}` }, 502);
    const ct = r.headers.get("content-type") ?? "audio/mpeg";
    const ext = ct.includes("wav") ? "wav" : ct.includes("ogg") ? "ogg" : "mp3";
    const buf = new Uint8Array(await r.arrayBuffer());
    const path = `${tc.organization_id}/${tc.user_id ?? "unknown"}/${tc.id}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from("call-recordings").upload(path, buf, { contentType: ct, upsert: true });
    if (upErr) return j({ error: "upload failed: " + upErr.message }, 500);

    // Create call_recordings row
    const { data: rec, error: insErr } = await supabase.from("call_recordings").insert({
      organization_id: tc.organization_id,
      user_id: tc.user_id,
      case_id: tc.case_id,
      contact_id: tc.contact_id,
      storage_path: path,
      mime_type: ct,
      size_bytes: buf.byteLength,
      duration_seconds: tc.duration_seconds,
      started_at: tc.answered_at ?? tc.initiated_at ?? new Date().toISOString(),
      ended_at: tc.ended_at,
      status: "uploaded",
    }).select("id").single();
    if (insErr || !rec) return j({ error: "insert failed: " + insErr?.message }, 500);

    // Fire-and-forget transcription
    fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/transcribe-recording`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
      },
      body: JSON.stringify({ recording_id: rec.id }),
    }).catch((e) => console.error("transcribe trigger failed", e));

    return j({ ok: true, recording_id: rec.id });
  } catch (e) {
    return j({ error: String((e as Error)?.message ?? e) }, 500);
  }
});

function j(o: unknown, s = 200) {
  return new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
}

// Provider → erlaubte Hostsuffixe.
function providerHostAllowlist(provider?: string | null): string[] {
  switch ((provider ?? "").toLowerCase()) {
    case "twilio":   return ["api.twilio.com", "media.twiliocdn.com"];
    case "placetel": return [".placetel.de", ".placetel.com"];
    case "sipgate":  return [".sipgate.io", ".sipgate.com", ".sipgate.de"];
    case "fonio":    return [".fonio.app", ".fonio.de"];
    default:         return [];
  }
}

function isPrivateOrLinkLocalIp(host: string): boolean {
  // IPv4
  const m4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m4) {
    const [a, b] = [parseInt(m4[1], 10), parseInt(m4[2], 10)];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  // IPv6 grob
  const h = host.toLowerCase();
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80:") || h.startsWith("::ffff:")) {
    return true;
  }
  return false;
}

async function guardRecordingUrl(rawUrl: string, allowedSuffixes: string[]): Promise<string | null> {
  let u: URL;
  try { u = new URL(rawUrl); } catch { return "invalid recording_url"; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "unsupported scheme";
  if (allowedSuffixes.length === 0) return "no provider allowlist (refusing fetch)";

  const host = u.hostname;
  const allowed = allowedSuffixes.some((s) =>
    s.startsWith(".") ? host.endsWith(s) || host === s.slice(1) : host === s,
  );
  if (!allowed) return `host not in provider allowlist: ${host}`;

  if (isPrivateOrLinkLocalIp(host)) return "private/link-local target blocked";

  // DNS-Auflösung gegen private Ranges prüfen
  try {
    const ips = await Deno.resolveDns(host, "A").catch(() => [] as string[]);
    const ips6 = await Deno.resolveDns(host, "AAAA").catch(() => [] as string[]);
    for (const ip of [...ips, ...ips6]) {
      if (isPrivateOrLinkLocalIp(ip)) return `resolved IP in private range: ${ip}`;
    }
  } catch (_) { /* DNS-Fehler nicht-fatal */ }

  return null;
}

