// Transcribe a call recording via Lovable AI Gateway (Gemini 2.5 Flash, audio in)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireServiceRole } from "../_shared/auth.ts";
import { safeUpstreamError } from "../_shared/safe-error.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SYSTEM = `Du transkribierst Vertriebsanrufe (Deutsch).
Identifiziere zwei Sprecher: "agent" (interner Vertrieb) und "customer" (Kunde/Lead).
Wenn unklar, nutze "speaker_1" / "speaker_2".
Antworte AUSSCHLIESSLICH im JSON-Format:
{
  "language": "de",
  "segments": [
    {"speaker": "agent"|"customer", "start_ms": number, "end_ms": number, "text": "..." }
  ]
}
Keine Markdown-Codefences. Keine Erklärungen.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const unauth = requireServiceRole(req); if (unauth) return unauth;
  try {
    const { recording_id } = await req.json();
    if (!recording_id) return jerr("recording_id required", 400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: rec, error: recErr } = await supabase
      .from("call_recordings").select("*").eq("id", recording_id).single();
    if (recErr || !rec) return jerr("recording not found", 404);
    if (!rec.storage_path) return jerr("no audio", 400);

    // Download audio
    const { data: blob, error: dlErr } = await supabase.storage
      .from("call-recordings").download(rec.storage_path);
    if (dlErr || !blob) return jerr("audio download failed: " + dlErr?.message, 500);

    const arr = new Uint8Array(await blob.arrayBuffer());
    const mime = rec.mime_type || "audio/mpeg";

    // ── Engine selection: Deepgram (preferred) or Lovable AI Gateway (fallback) ──
    const DEEPGRAM_KEY = Deno.env.get("DEEPGRAM_API_KEY");
    let parsed: { language?: string; segments: any[] } = { language: "de", segments: [] };
    let modelUsed = "google/gemini-2.5-flash";

    if (DEEPGRAM_KEY) {
      // Deepgram nova-3, German, diarization, smart formatting, paragraphs
      const dgUrl = "https://api.deepgram.com/v1/listen?model=nova-3&language=de&diarize=true&smart_format=true&punctuate=true&paragraphs=true&utterances=true";
      const dgResp = await fetch(dgUrl, {
        method: "POST",
        headers: { Authorization: `Token ${DEEPGRAM_KEY}`, "Content-Type": mime },
        body: arr,
      });
      if (!dgResp.ok) {
        const t = await dgResp.text();
        console.error("deepgram failed, falling back:", dgResp.status, t);
      } else {
        const dg = await dgResp.json();
        const utts = dg?.results?.utterances ?? [];
        // speaker 0/1 → agent/customer (heuristic: first speaker = agent)
        const firstSpeaker = utts[0]?.speaker;
        parsed.segments = utts.map((u: any) => ({
          speaker: u.speaker === firstSpeaker ? "agent" : "customer",
          start_ms: Math.round((u.start ?? 0) * 1000),
          end_ms:   Math.round((u.end   ?? 0) * 1000),
          text: u.transcript ?? "",
        }));
        parsed.language = dg?.results?.channels?.[0]?.detected_language ?? "de";
        modelUsed = "deepgram/nova-3";
      }
    }

    // Fallback: Lovable AI Gateway with Gemini Flash audio input
    if (parsed.segments.length === 0) {
      const b64 = btoa(String.fromCharCode(...arr));
      const apiKey = Deno.env.get("LOVABLE_API_KEY")!;
      const aiResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: SYSTEM },
            {
              role: "user",
              content: [
                { type: "text", text: "Transkribiere diese Aufnahme mit Sprecher-Diarisation und Zeitangaben." },
                { type: "input_audio", input_audio: { data: b64, format: mime.includes("wav") ? "wav" : "mp3" } },
              ],
            },
          ],
          response_format: { type: "json_object" },
        }),
      });

      if (aiResp.status === 429) return jerr("Rate limit, später erneut", 429);
      if (aiResp.status === 402) return jerr("AI-Guthaben aufgebraucht", 402);
      if (!aiResp.ok) {
        const t = await aiResp.text();
        await supabase.from("call_recordings").update({ status: "failed", error_message: `transcribe: ${aiResp.status}` }).eq("id", recording_id);
        return jerr(`AI error ${aiResp.status}: ${t}`, 500);
      }

      const aiJson = await aiResp.json();
      const content = aiJson.choices?.[0]?.message?.content ?? "{}";
      try { parsed = JSON.parse(content); } catch { parsed = { language: "de", segments: [] }; }
      modelUsed = "google/gemini-2.5-flash";
    }

    const segments = Array.isArray(parsed.segments) ? parsed.segments : [];
    const fullText = segments.map((s: any) => `${s.speaker}: ${s.text}`).join("\n");

    // Speaker stats
    let agentMs = 0, customerMs = 0, longestMonoMs = 0, currentSpeaker = "", currentRun = 0, pauses = 0, prevEnd = 0;
    for (const s of segments) {
      const dur = Math.max(0, (s.end_ms ?? 0) - (s.start_ms ?? 0));
      if (s.speaker === "agent") agentMs += dur; else customerMs += dur;
      if (s.speaker === currentSpeaker) currentRun += dur;
      else { longestMonoMs = Math.max(longestMonoMs, currentRun); currentSpeaker = s.speaker; currentRun = dur; }
      if (prevEnd && (s.start_ms - prevEnd) > 2000) pauses++;
      prevEnd = s.end_ms ?? prevEnd;
    }
    longestMonoMs = Math.max(longestMonoMs, currentRun);
    const total = agentMs + customerMs || 1;
    const speakerStats = {
      agent_talk_s: Math.round(agentMs / 1000),
      customer_talk_s: Math.round(customerMs / 1000),
      talk_ratio: +(agentMs / total).toFixed(2),
      listen_ratio: +(customerMs / total).toFixed(2),
      longest_monologue_s: Math.round(longestMonoMs / 1000),
      num_pauses: pauses,
    };

    await supabase.from("call_transcripts").upsert({
      organization_id: rec.organization_id,
      recording_id,
      language: parsed.language ?? "de",
      full_text: fullText,
      segments,
      speaker_stats: speakerStats,
      model_used: modelUsed,
    }, { onConflict: "recording_id" });

    await supabase.from("call_recordings").update({ status: "transcribed" }).eq("id", recording_id);

    // Trigger summarize if analysis allowed
    if (rec.consent_id) {
      const { data: consent } = await supabase
        .from("call_consents").select("analysis_allowed").eq("id", rec.consent_id).single();
      if (consent?.analysis_allowed) {
        fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/summarize-call`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({ recording_id }),
        }).catch(() => {});
      }
    }

    return new Response(JSON.stringify({ ok: true, segments: segments.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return safeUpstreamError(e, "transcribe-recording", corsHeaders);
  }
});

function jerr(msg: string, status: number) {
  return new Response(JSON.stringify({ error: msg }), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
