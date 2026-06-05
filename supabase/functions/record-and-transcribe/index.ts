// Upload an in-app voice recording, create consent + call_recording row,
// then trigger transcribe-recording (which chains summarize-call).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jerr(msg: string, status: number) {
  return new Response(JSON.stringify({ error: msg }), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return jerr("auth required", 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return jerr("invalid session", 401);
    const userId = u.user.id;

    const body = await req.json();
    const { case_id, contact_id, organization_id, audio_base64, mime_type, duration_seconds } = body ?? {};
    if (!organization_id || !audio_base64) return jerr("missing fields", 400);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // membership check
    const { data: member } = await admin.from("organization_members")
      .select("id").eq("user_id", userId).eq("organization_id", organization_id).maybeSingle();
    if (!member) return jerr("not a member", 403);

    // 1. Consent (user explicitly enabled the in-app transcription)
    const { data: consent, error: consErr } = await admin.from("call_consents").insert({
      organization_id,
      case_id: case_id ?? null,
      contact_id: contact_id ?? null,
      granted_by_user_id: userId,
      recording_allowed: true,
      analysis_allowed: true,
      source: "in_app_user_initiated",
      consent_text: "Vertriebler hat die Audio-Transkription im Gespräch manuell aktiviert.",
    }).select("id").single();
    if (consErr || !consent) return jerr("consent failed: " + consErr?.message, 500);

    // 2. Upload audio to storage
    const bytes = Uint8Array.from(atob(audio_base64), (c) => c.charCodeAt(0));
    const ext = mime_type?.includes("wav") ? "wav" : mime_type?.includes("mp4") ? "m4a" : "webm";
    const path = `${organization_id}/${userId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await admin.storage.from("call-recordings").upload(path, bytes, {
      contentType: mime_type ?? "audio/webm",
      upsert: false,
    });
    if (upErr) return jerr("upload failed: " + upErr.message, 500);

    // 3. Create recording row
    const { data: rec, error: recErr } = await admin.from("call_recordings").insert({
      organization_id,
      case_id: case_id ?? null,
      contact_id: contact_id ?? null,
      user_id: userId,
      consent_id: consent.id,
      storage_path: path,
      mime_type: mime_type ?? "audio/webm",
      size_bytes: bytes.length,
      duration_seconds: duration_seconds ?? null,
      status: "pending",
      ended_at: new Date().toISOString(),
    }).select("id").single();
    if (recErr || !rec) return jerr("recording row failed: " + recErr?.message, 500);

    // 4. Trigger transcription (await so the client can fetch suggestion immediately)
    const tResp = await fetch(`${SUPABASE_URL}/functions/v1/transcribe-recording`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}` },
      body: JSON.stringify({ recording_id: rec.id }),
    });
    const tJson = await tResp.json().catch(() => ({}));

    return new Response(JSON.stringify({ recording_id: rec.id, transcribe: tJson }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return jerr(e instanceof Error ? e.message : "unknown", 500);
  }
});
