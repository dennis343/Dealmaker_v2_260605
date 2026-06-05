// Returns TwiML that opens a Media Stream WebSocket for Call Intelligence.
// Twilio calls this on call answer with form-encoded params (CallSid, From, To).
// We reflect the session_id (passed as ?session_id=...) into Stream parameters.
//
// Live Coach: prepends a <Say> consent announcement to the TwiML when enabled
// in telephony_integrations. Both parties hear the announcement before the
// stream begins. Logs to call_consents (consent_method='audio_announcement').
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { verifyTwilioSignature } from "../_shared/twilio.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLIC_FN_URL = SUPABASE_URL.replace(/^https?:\/\//, "wss://");

const DEFAULT_TEXT =
  "Dieses Gespräch wird zu Coaching-Zwecken KI-analysiert. " +
  "Die Analyse ist nur für den Berater sichtbar. " +
  "Falls Sie nicht einverstanden sind, teilen Sie dies bitte jetzt mit.";

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

Deno.serve(async (req) => {
  // Twilio webhooks are signed; reject anything we can't verify before any
  // DB write, AI call, or consent log.
  const formForSig = req.method === "POST" ? await req.clone().formData().then((f) => {
    const p = new URLSearchParams();
    for (const [k, v] of f.entries()) p.append(k, String(v));
    return p;
  }).catch(() => null) : null;
  const bad = await verifyTwilioSignature(req, formForSig);
  if (bad) return bad;

  const url = new URL(req.url);
  const sessionId = url.searchParams.get("session_id") ?? "";

  // Per-session single-use nonce that the WebSocket handler verifies before
  // accepting the upgrade. Prevents stream hijacking by an attacker who
  // discovers a session_id.
  let nonce = "";
  if (SUPABASE_URL && SERVICE_ROLE && sessionId) {
    try {
      const sbForNonce = createClient(SUPABASE_URL, SERVICE_ROLE);
      const buf = new Uint8Array(32);
      crypto.getRandomValues(buf);
      nonce = Array.from(buf).map((b) => b.toString(16).padStart(2, "0")).join("");
      await sbForNonce
        .from("call_sessions")
        .update({ stream_nonce: nonce, stream_nonce_used_at: null })
        .eq("id", sessionId);
    } catch (e) {
      console.error("twilio-twiml nonce persist failed", e);
      nonce = "";
    }
  }

  const wsUrl = `${PUBLIC_FN_URL}/functions/v1/twilio-media-stream?session_id=${encodeURIComponent(sessionId)}${nonce ? `&nonce=${nonce}` : ""}`;

  // Try to load consent config + session for the announcement.
  let announceEnabled = true;
  let announcementText = DEFAULT_TEXT;
  let voice = "alice";
  let lang = "de-DE";
  let pauseSec = 1;

  try {
    if (SUPABASE_URL && SERVICE_ROLE && sessionId) {
      const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
      const { data: session } = await sb
        .from("call_sessions")
        .select("id, organization_id, user_id")
        .eq("id", sessionId)
        .maybeSingle();

      if (session?.organization_id) {
        const { data: integration } = await sb
          .from("telephony_integrations")
          .select(
            "consent_announcement_enabled, consent_announcement_text, consent_announcement_voice, consent_announcement_lang, consent_announcement_pause_sec",
          )
          .eq("organization_id", session.organization_id)
          .maybeSingle();
        if (integration) {
          announceEnabled = integration.consent_announcement_enabled ?? true;
          announcementText = integration.consent_announcement_text ?? DEFAULT_TEXT;
          voice = integration.consent_announcement_voice ?? "alice";
          lang = integration.consent_announcement_lang ?? "de-DE";
          pauseSec = integration.consent_announcement_pause_sec ?? 1;
        }

        if (announceEnabled) {
          // Log consent (idempotent-ish via session_id index; duplicates are harmless)
          await sb.from("call_consents").insert({
            organization_id: session.organization_id,
            granted_by_user_id: session.user_id,
            call_session_id: session.id,
            source: "audio_announcement",
            consent_method: "audio_announcement",
            call_type: "phone",
            announcement_text: announcementText,
            confirmed_at: new Date().toISOString(),
            recording_allowed: true,
            analysis_allowed: true,
            consent_text: announcementText,
          }).then(() => {}, () => {});
        }
      }
    }
  } catch (e) {
    console.error("twilio-twiml consent lookup failed", e);
  }

  const sayBlock = announceEnabled
    ? `  <Say voice="${escapeXml(voice)}" language="${escapeXml(lang)}">${escapeXml(announcementText)}</Say>\n  <Pause length="${Math.max(0, pauseSec)}"/>\n`
    : "";

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
${sayBlock}  <Start>
    <Stream url="${wsUrl}">
      <Parameter name="session_id" value="${sessionId}"/>
    </Stream>
  </Start>
  <Pause length="3600"/>
</Response>`;
  return new Response(twiml, { headers: { "Content-Type": "text/xml" } });
});
