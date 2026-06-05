// Twilio Media Streams WebSocket receiver.
//
// Pipeline:
//   Twilio (μ-law 8 kHz, base64 frames @ 20 ms)
//     → buffer 2 s (= 100 frames)
//     → μ-law → PCM16 → tiny WAV → OpenAI Whisper
//     → GPT-4o-mini classify (emotion / objection / buying signal / hint)
//     → INSERT call_events
//     → Realtime broadcast on channel `call:{session_id}`
//
// Compliance: Wirkungseinschätzung, keine Diagnose. System-Prompt enforced.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { verifyTwilioSignature } from "../_shared/twilio.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPENAI_KEY = Deno.env.get("OPENAI_API_KEY")!;

const FRAMES_PER_CHUNK = 100; // ~2 s at 20 ms frames

// μ-law → linear PCM16 (ITU-T G.711)
function ulawToPcm16(ulaw: Uint8Array): Int16Array {
  const out = new Int16Array(ulaw.length);
  for (let i = 0; i < ulaw.length; i++) {
    let u = ~ulaw[i] & 0xff;
    const sign = u & 0x80;
    const exp = (u >> 4) & 0x07;
    const mant = u & 0x0f;
    let sample = ((mant << 3) + 0x84) << exp;
    sample -= 0x84;
    out[i] = sign ? -sample : sample;
  }
  return out;
}

function pcm16ToWav(pcm: Int16Array, sampleRate = 8000): Uint8Array {
  const dataLen = pcm.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const dv = new DataView(buf);
  const wstr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  wstr(0, "RIFF");
  dv.setUint32(4, 36 + dataLen, true);
  wstr(8, "WAVE"); wstr(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  wstr(36, "data"); dv.setUint32(40, dataLen, true);
  for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, pcm[i], true);
  return new Uint8Array(buf);
}

function b64decode(b64: string): Uint8Array {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

const SYSTEM = `Du analysierst ein laufendes Vertriebsgespräch (Deutsch, Inkasso/Schuldenregulierung).
Compliance: KEINE Diagnose, KEINE objektive Emotionserkennung. Formuliere als Wirkungseinschätzung / Indikator.
Antworte ausschließlich als JSON nach dem Tool-Schema.
- emotion: kurzes Label ("ruhig", "skeptisch", "stress-indikator", "interessiert", "abwehrend"...)
- objection_detected: true wenn klarer Einwand erkannt
- objection_type: einer von ["price","timing","trust","authority","need","other"] oder null
- objection_phrase: 1 Zitat des Einwands (max 80 Zeichen) oder null
- buying_signal: true bei klarem Kaufsignal (Frage zu Konditionen, Termin, nächsten Schritten)
- coaching_hint: 1 Imperativ-Satz, max 100 Zeichen, oder null
- urgency: 0..3 (wie dringlich der Hint ist)`;

const TOOL = {
  type: "function" as const,
  function: {
    name: "emit_event",
    description: "Strukturiertes Live-Coaching-Event",
    parameters: {
      type: "object",
      properties: {
        emotion: { type: "string" },
        emotion_confidence: { type: "number" },
        objection_detected: { type: "boolean" },
        objection_type: { type: ["string", "null"], enum: ["price", "timing", "trust", "authority", "need", "other", null] },
        objection_phrase: { type: ["string", "null"] },
        buying_signal: { type: "boolean" },
        coaching_hint: { type: ["string", "null"] },
        urgency: { type: "integer", minimum: 0, maximum: 3 },
      },
      required: ["emotion", "objection_detected", "buying_signal", "urgency"],
    },
  },
};

async function transcribe(wav: Uint8Array): Promise<{ text: string; bytes: number }> {
  const fd = new FormData();
  fd.append("file", new Blob([wav], { type: "audio/wav" }), "chunk.wav");
  fd.append("model", "whisper-1");
  fd.append("language", "de");
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${OPENAI_KEY}` },
    body: fd,
  });
  if (!r.ok) throw new Error(`whisper ${r.status}`);
  const j = await r.json();
  return { text: String(j.text ?? "").trim(), bytes: wav.length };
}

async function analyze(transcript: string, prior: string[]) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${OPENAI_KEY}` },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: `Vorheriger Kontext:\n${prior.slice(-5).join("\n")}\n\nNeues Segment:\n${transcript}` },
      ],
      tools: [TOOL],
      tool_choice: { type: "function", function: { name: "emit_event" } },
    }),
  });
  if (!r.ok) throw new Error(`gpt ${r.status}`);
  const j = await r.json();
  const args = j.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  return {
    event: args ? JSON.parse(args) : null,
    usage: {
      prompt_tokens: j.usage?.prompt_tokens ?? 0,
      completion_tokens: j.usage?.completion_tokens ?? 0,
    },
  };
}

Deno.serve(async (req) => {
  const upgrade = req.headers.get("upgrade") || "";
  if (upgrade.toLowerCase() !== "websocket") {
    return new Response("ws only", { status: 426 });
  }
  // Twilio signs the WebSocket upgrade URL (no body params for WS).
  const bad = await verifyTwilioSignature(req, null);
  if (bad) return bad;

  const url = new URL(req.url);
  const sessionId = url.searchParams.get("session_id") ?? "";
  const nonce = url.searchParams.get("nonce") ?? "";
  const sb = createClient(SUPABASE_URL, SERVICE_ROLE);

  // Per-session single-use nonce: must match the value twilio-twiml stored
  // for this session and must not have been consumed yet. Atomic update
  // ensures only the first connection wins.
  if (!sessionId || !nonce) {
    return new Response("missing session_id or nonce", { status: 403 });
  }
  const { data: claimed, error: claimErr } = await sb
    .from("call_sessions")
    .update({ stream_nonce_used_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("stream_nonce", nonce)
    .is("stream_nonce_used_at", null)
    .select("id")
    .maybeSingle();
  if (claimErr || !claimed) {
    console.warn("twilio-media-stream nonce claim rejected", { sessionId, claimErr });
    return new Response("invalid or used nonce", { status: 403 });
  }

  const channel = sb.channel(`call:${sessionId}`);
  channel.subscribe();

  const { socket, response } = Deno.upgradeWebSocket(req);
  let orgId: string | null = null;
  let frameBuf: Uint8Array[] = [];
  const transcriptHistory: string[] = [];
  let processing = false;
  const usage = { whisper_seconds: 0, whisper_calls: 0, gpt_prompt_tokens: 0, gpt_completion_tokens: 0, gpt_calls: 0 };

  // Resolve org early
  (async () => {
    const { data } = await sb.from("call_sessions").select("organization_id").eq("id", sessionId).maybeSingle();
    orgId = data?.organization_id ?? null;
  })();

  const flush = async () => {
    if (processing || !orgId || frameBuf.length === 0) return;
    processing = true;
    const frames = frameBuf;
    frameBuf = [];
    try {
      const total = frames.reduce((n, f) => n + f.length, 0);
      const merged = new Uint8Array(total);
      let off = 0;
      for (const f of frames) { merged.set(f, off); off += f.length; }
      const pcm = ulawToPcm16(merged);
      const wav = pcm16ToWav(pcm, 8000);
      const { text } = await transcribe(wav);
      usage.whisper_calls += 1;
      usage.whisper_seconds += pcm.length / 8000;
      if (!text || text.length < 3) { processing = false; return; }
      transcriptHistory.push(text);
      const { event: evt, usage: u } = await analyze(text, transcriptHistory);
      usage.gpt_calls += 1;
      usage.gpt_prompt_tokens += u.prompt_tokens;
      usage.gpt_completion_tokens += u.completion_tokens;
      if (!evt) { processing = false; return; }

      const row = {
        organization_id: orgId,
        session_id: sessionId,
        event_type: evt.buying_signal ? "buying_signal" : evt.objection_detected ? "objection" : "hint",
        transcript_segment: text,
        emotion: evt.emotion ?? null,
        emotion_confidence: evt.emotion_confidence ?? null,
        objection_detected: !!evt.objection_detected,
        objection_type: evt.objection_type ?? null,
        objection_phrase: evt.objection_phrase ?? null,
        buying_signal: !!evt.buying_signal,
        coaching_hint: evt.coaching_hint ?? null,
        urgency: evt.urgency ?? 0,
      };
      const { data: inserted } = await sb.from("call_events").insert(row).select("*").single();
      if (inserted) {
        await channel.send({ type: "broadcast", event: "event", payload: inserted });
      }
    } catch (e) {
      console.error("flush error", e);
    } finally {
      processing = false;
    }
  };

  const persistUsage = async () => {
    try {
      const { data: cur } = await sb.from("call_sessions").select("analysis").eq("id", sessionId).maybeSingle();
      const merged = { ...(cur?.analysis ?? {}), usage: { ...((cur?.analysis as any)?.usage ?? {}), live: usage } };
      await sb.from("call_sessions").update({ analysis: merged }).eq("id", sessionId);
    } catch (e) { console.error("usage persist", e); }
  };

  socket.onmessage = (ev) => {
    try {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer));
      if (msg.event === "media" && msg.media?.payload) {
        frameBuf.push(b64decode(msg.media.payload));
        if (frameBuf.length >= FRAMES_PER_CHUNK) flush();
      } else if (msg.event === "stop") {
        flush().finally(persistUsage);
      }
    } catch {/* ignore */}
  };
  socket.onclose = () => { flush().finally(() => persistUsage().finally(() => sb.removeChannel(channel))); };
  socket.onerror = (e) => console.error("ws error", e);

  return response;
});
