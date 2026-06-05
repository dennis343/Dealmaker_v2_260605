// Twilio status callback. On `completed`, kicks finalize-call-session.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { verifyTwilioSignature } from "../_shared/twilio.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req) => {
  try {
    const form = await req.formData();
    const sigParams = new URLSearchParams();
    for (const [k, v] of form.entries()) sigParams.append(k, String(v));
    const bad = await verifyTwilioSignature(req, sigParams);
    if (bad) return bad;

    const callSid = String(form.get("CallSid") ?? "");
    const callStatus = String(form.get("CallStatus") ?? "");
    const duration = Number(form.get("CallDuration") ?? 0);

    if (!callSid) return new Response("ok");

    const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
    const { data: session } = await sb
      .from("call_sessions")
      .select("id")
      .eq("twilio_call_sid", callSid)
      .maybeSingle();

    if (!session) return new Response("ok");

    if (callStatus === "completed" || callStatus === "failed" || callStatus === "no-answer" || callStatus === "busy") {
      await sb.from("call_sessions").update({
        status: callStatus === "completed" ? "completed" : "failed",
        ended_at: new Date().toISOString(),
        duration_sec: duration || null,
      }).eq("id", session.id);

      // Fire-and-forget post-call analysis
      fetch(`${SUPABASE_URL}/functions/v1/finalize-call-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${SERVICE_ROLE}`,
        },
        body: JSON.stringify({ session_id: session.id }),
      }).catch(() => {});
    }
    return new Response("ok");
  } catch (e) {
    console.error("twilio-status error", e);
    return new Response("ok");
  }
});
