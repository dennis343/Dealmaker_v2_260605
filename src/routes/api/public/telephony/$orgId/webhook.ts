// Public webhook endpoint receiving call events from telephony providers
// (Placetel, sipgate, Twilio, generic). Path: /api/public/telephony/$orgId/webhook
//
// Security:
//  - HMAC-SHA256 of the raw body using the org's webhook_secret.
//    Header: X-Telephony-Signature: <hex>.
//  - Optional X-Telephony-Timestamp header: when present, must be within ±5 min.
//  - Fallback: ?token=<secret> (constant-time compare).
//  - Replay protection: events with a stable provider-side id are stored once;
//    duplicate (org, provider, event_id) triples are rejected with HTTP 200
//    after being logged.
//  - Every attempt (valid or rejected) is persisted to telephony_webhook_events
//    so administrators can troubleshoot integration issues.
import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { decryptSecret } from "@/lib/mail-crypto.server";
import { canTransition, mapWebhookToState, isTerminal, type CallState } from "@/lib/telephony-state-machine";
import { phoneVariants, phoneSuffix } from "@/lib/phone-match";
import { sendPushToUser } from "@/lib/push-send.server";

const MAX_BODY_BYTES = 256 * 1024; // 256 KB
const MAX_CLOCK_SKEW_S = 5 * 60;

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a); const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function normalize(p?: string | null) {
  return (p ?? "").replace(/[^\d+]/g, "");
}

type Normalized = {
  provider_call_id?: string;
  event_id?: string;
  event_type?: string;
  direction?: "inbound" | "outbound";
  status?: string;
  from_number?: string;
  to_number?: string;
  caller_extension?: string;
  ringing_at?: string;
  answered_at?: string;
  ended_at?: string;
  duration_seconds?: number;
  hangup_cause?: string;
  hangup_by?: string;
  recording_url?: string;
  user_email?: string;
};

function normalizePayload(provider: string, p: any): Normalized {
  if (provider === "placetel" || p?.event) {
    const ev = String(p.event ?? p.type ?? "").toLowerCase();
    let status: string | undefined;
    // Placetel Notify-API kennt u. a.: IncomingCall, OutgoingCall, Ringing,
    // CallAccepted, CallEstablished, Hangup, CallTerminated, CallMissed,
    // IncomingCallTerminated. Wir mappen tolerant per Substring.
    if (
      ev.includes("missed") ||
      ev.includes("hangup") ||
      ev.includes("terminat") ||
      ev.includes("complete") ||
      ev === "end" || ev.endsWith("end") || ev.endsWith("ended")
    ) status = "ended";
    else if (ev.includes("accept") || ev.includes("answer") || ev.includes("establish") || ev.includes("inprogress") || ev.includes("in_progress")) status = "answered";
    else if (ev.includes("ring") || ev.includes("new") || ev.includes("incoming") || ev.includes("outgoing") || ev.includes("dial")) status = "ringing";
    const tsRaw = p.timestamp ?? p.time ?? p.event_time ?? null;
    const ts = tsRaw
      ? new Date(typeof tsRaw === "number" || /^\d+$/.test(String(tsRaw))
          ? Number(tsRaw) * (String(tsRaw).length > 10 ? 1 : 1000)
          : tsRaw).toISOString()
      : undefined;
    const callId = String(p.call_id ?? p.callId ?? p.unique_id ?? p.uniqueId ?? p.id ?? "");
    return {
      provider_call_id: callId || undefined,
      event_id: p.event_id ?? p.eventId ?? `${callId}:${ev}:${tsRaw ?? ""}`,
      event_type: ev || undefined,
      direction: (p.direction ?? (ev.includes("incoming") ? "in" : "out")).toString().startsWith("in") ? "inbound" : "outbound",
      status,
      from_number: normalize(p.from ?? p.caller ?? p.from_number),
      to_number: normalize(p.to ?? p.callee ?? p.to_number),
      caller_extension: p.user ?? p.extension ?? undefined,
      ringing_at: status === "ringing" ? ts : undefined,
      answered_at: status === "answered" ? ts : undefined,
      ended_at: status === "ended" ? ts : undefined,
      duration_seconds: typeof p.duration === "number" ? p.duration : (p.duration ? Number(p.duration) : undefined),
      hangup_cause: p.cause ?? p.reason ?? p.hangup_cause ?? undefined,
      hangup_by: p.hangup_by ?? p.terminated_by ?? undefined,
      recording_url: p.recording_url ?? p.recording ?? undefined,
      user_email: p.user_email ?? p.email ?? undefined,
    };
  }
  if (p?.CallSid) {
    const status = String(p.CallStatus ?? "").toLowerCase();
    return {
      provider_call_id: p.CallSid,
      event_id: `${p.CallSid}:${status}:${p.SequenceNumber ?? ""}`,
      event_type: status,
      direction: p.Direction?.includes("inbound") ? "inbound" : "outbound",
      status: status === "completed" ? "ended"
        : status === "in-progress" ? "answered"
        : status === "ringing" ? "ringing"
        : status === "no-answer" ? "no_answer"
        : status === "failed" ? "failed" : status,
      from_number: normalize(p.From),
      to_number: normalize(p.To),
      duration_seconds: p.CallDuration ? Number(p.CallDuration) : undefined,
      ended_at: status === "completed" ? new Date().toISOString() : undefined,
      recording_url: p.RecordingUrl ?? undefined,
    };
  }
  return {
    provider_call_id: p.id ?? p.callId,
    event_id: p.event_id ?? p.eventId ?? p.id ?? p.callId,
    event_type: p.type ?? p.event,
    direction: p.direction === "incoming" ? "inbound" : "outbound",
    status: p.status,
    from_number: normalize(p.from),
    to_number: normalize(p.to),
    duration_seconds: p.duration,
    ended_at: p.endedAt ?? p.ended_at,
  };
}

async function findUserByEmail(orgId: string, email?: string) {
  if (!email) return null;
  const { data } = await supabaseAdmin.from("organization_members")
    .select("user_id").eq("organization_id", orgId).eq("email", email.toLowerCase()).maybeSingle();
  return data?.user_id ?? null;
}

async function findCaseByPhone(orgId: string, phone?: string) {
  if (!phone) return { case_id: null, contact_id: null };

  // 1) Try all reasonable format variants (E.164, local DE, no-plus, …).
  const variants = phoneVariants(phone);
  let contact: { id: string } | null = null;
  if (variants.length) {
    const { data } = await supabaseAdmin.from("contacts")
      .select("id")
      .eq("organization_id", orgId)
      .in("normalized_phone", variants)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    contact = data ?? null;
  }

  // 2) Suffix fallback — match on the last 9 digits, which uniquely
  //    identifies a real-world DE number regardless of formatting.
  if (!contact) {
    const suffix = phoneSuffix(phone, 9);
    if (suffix.length >= 7) {
      const { data } = await supabaseAdmin.from("contacts")
        .select("id, normalized_phone")
        .eq("organization_id", orgId)
        .ilike("normalized_phone", `%${suffix}`)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      contact = data ?? null;
    }
  }

  if (!contact) return { case_id: null, contact_id: null };
  const { data: deal } = await supabaseAdmin.from("deals")
    .select("id").eq("organization_id", orgId).eq("contact_id", contact.id)
    .is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return { case_id: deal?.id ?? null, contact_id: contact.id };
}

async function logEvent(row: {
  organization_id: string;
  provider: string;
  event_id?: string | null;
  event_type?: string | null;
  provider_call_id?: string | null;
  signature_method?: string | null;
  signature_valid: boolean;
  http_status: number;
  error_message?: string | null;
  source_ip?: string | null;
  user_agent?: string | null;
  request_headers?: any;
  payload?: any;
}) {
  try {
    await supabaseAdmin.from("telephony_webhook_events" as any).insert(row as any);
  } catch {
    // best effort
  }
}

export const Route = createFileRoute("/api/public/telephony/$orgId/webhook")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const orgId = params.orgId;
        const headers = Object.fromEntries(request.headers);
        const sourceIp =
          (request.headers.get("cf-connecting-ip") ??
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
            null) || null;
        const userAgent = request.headers.get("user-agent") ?? null;

        // Reject oversized payloads
        const contentLen = Number(request.headers.get("content-length") ?? 0);
        if (contentLen && contentLen > MAX_BODY_BYTES) {
          return new Response("payload too large", { status: 413 });
        }
        const body = await request.text();
        if (body.length > MAX_BODY_BYTES) {
          return new Response("payload too large", { status: 413 });
        }

        const { data: cfg } = await supabaseAdmin.from("telephony_integrations")
          .select("*").eq("organization_id", orgId).maybeSingle();
        if (!cfg || !cfg.is_active) {
          return new Response("integration inactive", { status: 404 });
        }

        // Verify signature (webhook secret is stored encrypted at rest)
        const webhookSecret = (await decryptSecret(cfg.webhook_secret_encrypted)) ?? "";
        const sigHeader = request.headers.get("x-telephony-signature");
        const tsHeader = request.headers.get("x-telephony-timestamp");
        const url = new URL(request.url);
        const tokenQuery = url.searchParams.get("token");
        let authed = false;
        let sigMethod = "none";
        let authError: string | null = null;

        if (sigHeader) {
          sigMethod = "hmac";
          // Timestamp window check (when supplied) for replay defense
          if (tsHeader) {
            const t = Number(tsHeader);
            const nowS = Math.floor(Date.now() / 1000);
            if (!Number.isFinite(t) || Math.abs(nowS - t) > MAX_CLOCK_SKEW_S) {
              authError = "timestamp out of window";
            }
          }
          if (!authError) {
            const signedPayload = tsHeader ? `${tsHeader}.${body}` : body;
            const expected = createHmac("sha256", webhookSecret).update(signedPayload).digest("hex");
            authed = safeEqual(sigHeader.toLowerCase(), expected.toLowerCase());
            if (!authed) authError = "invalid HMAC";
          }
        } else if (tokenQuery) {
          sigMethod = "token";
          authed = safeEqual(tokenQuery, webhookSecret);
          if (!authed) authError = "invalid token";
        } else {
          authError = "missing signature";
        }

        if (!authed) {
          await supabaseAdmin.from("telephony_integrations")
            .update({ webhook_last_error: authError ?? "unauthorized" }).eq("id", cfg.id);
          await logEvent({
            organization_id: orgId,
            provider: cfg.provider,
            signature_method: sigMethod,
            signature_valid: false,
            http_status: 401,
            error_message: authError,
            source_ip: sourceIp,
            user_agent: userAgent,
            request_headers: headers,
            payload: body.slice(0, 4096),
          });
          return new Response("invalid signature", { status: 401 });
        }

        let payload: any;
        try {
          payload = body ? JSON.parse(body) : {};
        } catch {
          payload = Object.fromEntries(new URLSearchParams(body));
        }

        const n = normalizePayload(cfg.provider, payload);

        // Replay protection on (org, provider, event_id)
        if (n.event_id) {
          const { data: dup } = await supabaseAdmin.from("telephony_webhook_events" as any)
            .select("id")
            .eq("organization_id", orgId)
            .eq("provider", cfg.provider)
            .eq("event_id", n.event_id)
            .eq("signature_valid", true)
            .maybeSingle();
          if (dup) {
            await logEvent({
              organization_id: orgId,
              provider: cfg.provider,
              event_id: n.event_id,
              event_type: n.event_type,
              provider_call_id: n.provider_call_id,
              signature_method: sigMethod,
              signature_valid: true,
              http_status: 200,
              error_message: "duplicate (replay)",
              source_ip: sourceIp,
              user_agent: userAgent,
              request_headers: headers,
              payload,
            });
            return new Response(JSON.stringify({ ok: true, duplicate: true }), {
              status: 200, headers: { "Content-Type": "application/json" },
            });
          }
        }

        const userId = await findUserByEmail(orgId, n.user_email);
        const link = (n.direction === "outbound")
          ? await findCaseByPhone(orgId, n.to_number)
          : await findCaseByPhone(orgId, n.from_number);

        const update: Record<string, any> = {
          status: n.status,
          ...(n.ringing_at ? { ringing_at: n.ringing_at } : {}),
          ...(n.answered_at ? { answered_at: n.answered_at } : {}),
          ...(n.ended_at ? { ended_at: n.ended_at } : {}),
          ...(typeof n.duration_seconds === "number" ? { duration_seconds: n.duration_seconds } : {}),
          ...(n.hangup_cause ? { hangup_cause: n.hangup_cause } : {}),
          ...(n.hangup_by ? { hangup_by: n.hangup_by } : {}),
          ...(n.recording_url ? { recording_url: n.recording_url } : {}),
          raw_payload: payload,
        };

        let savedId: string | null = null;
        let processError: string | null = null;
        let newState: CallState | null = null;
        let priorState: string | null = null;
        if (n.provider_call_id) {
          const { data: existing } = await supabaseAdmin.from("telephony_calls")
            .select("id, user_id, case_id, contact_id, state")
            .eq("organization_id", orgId).eq("provider", cfg.provider)
            .eq("provider_call_id", n.provider_call_id).maybeSingle();

          // State-Machine: nächsten State aus Webhook ableiten.
          const candidate = mapWebhookToState({
            eventType: n.event_type,
            status: n.status,
            direction: n.direction,
            hangupCause: n.hangup_cause,
          });
          priorState = (existing as any)?.state ?? null;
          if (candidate && canTransition(priorState, candidate)) {
            newState = candidate;
            update.state = candidate;
            update.last_event_at = new Date().toISOString();
            if (candidate === "sip_accepted") update.sip_accepted_at = new Date().toISOString();
            if (candidate === "outbound_dialing") update.outbound_started_at = new Date().toISOString();
            if (candidate === "connected") update.connected_at = new Date().toISOString();
            if (isTerminal(candidate) && !update.ended_at) update.ended_at = new Date().toISOString();
            if (candidate === "failed") {
              update.state_reason = n.hangup_cause ? `Webhook: ${n.hangup_cause}` : "Webhook meldet Fehler";
            }
          }

          if (existing) {
            if (!existing.user_id && userId) update.user_id = userId;
            if (!existing.case_id && link.case_id) update.case_id = link.case_id;
            if (!existing.contact_id && link.contact_id) update.contact_id = link.contact_id;
            const { error } = await supabaseAdmin.from("telephony_calls").update(update as any).eq("id", existing.id);
            if (error) processError = error.message;
            savedId = existing.id;
          } else {
            const insertRow: any = {
              organization_id: orgId,
              provider: cfg.provider,
              provider_call_id: n.provider_call_id,
              direction: n.direction ?? "outbound",
              from_number: n.from_number ?? null,
              to_number: n.to_number ?? null,
              to_number_normalized: normalize(n.direction === "inbound" ? n.from_number : n.to_number),
              caller_extension: n.caller_extension ?? null,
              user_id: userId,
              case_id: link.case_id,
              contact_id: link.contact_id,
              ...update,
            };
            const { data: ins, error } = await supabaseAdmin.from("telephony_calls").insert(insertRow).select("id").single();
            if (error) processError = error.message;
            savedId = ins?.id ?? null;

            // Wake the assigned user via Web Push on inbound ringing.
            if (savedId && userId && n.direction === "inbound" && (String(newState) === "ringing" || n.status === "ringing")) {
              const fromDisplay = n.from_number || "Unbekannt";
              const url = link.case_id ? `/leads/${link.case_id}` : "/";
              sendPushToUser(userId, {
                title: `📞 Eingehender Anruf · ${fromDisplay}`,
                body: link.case_id ? "Kontakt erkannt — tippen zum Öffnen" : "Unbekannter Anrufer",
                url,
                tag: `call-${savedId}`,
                caseId: link.case_id ?? null,
                callId: savedId,
              }).catch((e) => console.error("[telephony] push send failed", e));
            }
          }

          // Lifecycle-Event spiegeln (Webhook → telephony_call_events).
          try {
            await supabaseAdmin.from("telephony_call_events" as any).insert({
              organization_id: orgId,
              telephony_call_id: savedId,
              provider_call_id: n.provider_call_id,
              provider: cfg.provider,
              event_type: `webhook.${n.event_type ?? n.status ?? "event"}`,
              state: newState,
              state_reason: newState === "failed" ? (n.hangup_cause ?? null) : null,
              direction: n.direction === "inbound" ? "inbound_sip" : "outbound_target",
              endpoint: null,
              status_code: null,
              message: newState
                ? `Webhook „${n.event_type ?? n.status}" → State „${newState}"${priorState ? ` (vorher „${priorState}")` : ""}`
                : `Webhook „${n.event_type ?? n.status}" (kein State-Wechsel)`,
              raw_payload: payload,
            } as any);
          } catch (e) {
            console.warn("telephony_call_events insert failed", e);
          }
        }


        await supabaseAdmin.from("telephony_integrations").update({
          webhook_last_event_at: new Date().toISOString(),
          webhook_last_error: processError,
        }).eq("id", cfg.id);

        // If a recording URL is now present and call ended, fire-and-forget pull into storage + transcription
        if (savedId && n.recording_url && n.status === "ended") {
          const url = `${process.env.SUPABASE_URL}/functions/v1/pull-telephony-recording`;
          fetch(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
            },
            body: JSON.stringify({ telephony_call_id: savedId }),
          }).catch((e) => console.error("pull-recording trigger failed", e));
        }

        await logEvent({
          organization_id: orgId,
          provider: cfg.provider,
          event_id: n.event_id ?? null,
          event_type: n.event_type ?? null,
          provider_call_id: n.provider_call_id ?? null,
          signature_method: sigMethod,
          signature_valid: true,
          http_status: processError ? 500 : 200,
          error_message: processError,
          source_ip: sourceIp,
          user_agent: userAgent,
          request_headers: headers,
          payload,
        });

        return new Response(JSON.stringify({ ok: !processError, id: savedId }), {
          status: processError ? 500 : 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
