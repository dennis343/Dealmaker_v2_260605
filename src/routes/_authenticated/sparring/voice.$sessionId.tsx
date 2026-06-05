import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  createSparringRealtimeToken,
  finalizeAndEvaluateSparring,
} from "@/lib/sparring.functions";
import { computeVoiceMetrics } from "@/lib/voice-metrics";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Mic, MicOff, PhoneOff, Trophy, ArrowLeft, AlertTriangle, Volume2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sparring/voice/$sessionId")({
  component: VoiceSparringPage,
  head: () => ({
    meta: [
      { title: "Voice-Sparring · Sparring" },
      { name: "description", content: "Live-Sprach-Sparring mit KI-Persona via WebRTC." },
    ],
  }),
});

type Turn = { speaker: "user" | "ai"; text: string; at: number; durationSec?: number };

function VoiceSparringPage() {
  const { sessionId } = Route.useParams();
  const navigate = useNavigate();
  const mintToken = useServerFn(createSparringRealtimeToken);
  const finalize = useServerFn(finalizeAndEvaluateSparring);

  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "ended" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<any>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const startedAtRef = useRef<number>(0);
  const userPartialRef = useRef<string>("");
  const aiPartialRef = useRef<string>("");
  const turnsRef = useRef<Turn[]>([]);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    if (status !== "live") return;
    const i = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(i);
  }, [status]);

  useEffect(() => {
    return () => {
      teardown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function teardown() {
    try { dcRef.current?.close(); } catch {}
    try { pcRef.current?.close(); } catch {}
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    dcRef.current = null;
    pcRef.current = null;
    localStreamRef.current = null;
  }

  async function startCall() {
    setStatus("connecting");
    setErrorMsg(null);
    try {
      const token = await mintToken({ data: { sessionId } });

      const pc = new RTCPeerConnection();
      pcRef.current = pc;

      const remoteAudio = remoteAudioRef.current ?? new Audio();
      remoteAudio.autoplay = true;
      remoteAudioRef.current = remoteAudio;
      pc.ontrack = (e) => {
        if (e.streams[0]) remoteAudio.srcObject = e.streams[0];
      };

      const local = await navigator.mediaDevices.getUserMedia({
        audio: {
          // Verhindert, dass die KI-Stimme aus dem Lautsprecher das Mikrofon
          // triggert und der Server-VAD die KI mitten im Satz unterbricht.
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      localStreamRef.current = local;
      local.getTracks().forEach((t) => pc.addTrack(t, local));

      const dc = pc.createDataChannel("oai-events");
      dcRef.current = dc;
      dc.onmessage = handleRealtimeEvent;
      dc.onopen = () => {
        // Transkription + unempfindlicheres Server-VAD, damit Echo/Hintergrund-
        // geraeusche die KI-Antwort nicht abschneiden. Hoehere Schwelle und
        // laengere geforderte Stille bevor eine User-Unterbrechung anerkannt
        // wird; eine echte Unterbrechung bleibt weiterhin moeglich.
        try {
          dc.send(JSON.stringify({
            type: "session.update",
            session: {
              input_audio_transcription: { model: "whisper-1" },
              turn_detection: {
                // Unempfindlicheres VAD: Husten, Räuspern, kurze
                // Zustimmungslaute ("mhm", "ja") sollen die KI NICHT
                // unterbrechen. Erst nach ~1.4 s zusammenhängender Sprache
                // mit hoher Energie wird ein echter User-Turn erkannt.
                type: "server_vad",
                threshold: 0.85,
                prefix_padding_ms: 500,
                silence_duration_ms: 1400,
                create_response: true,
                interrupt_response: true,
              },
            },
          }));
        } catch (e) { console.warn("session.update failed", e); }
      };


      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpRes = await fetch(`https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(token.model)}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token.clientSecret}`,
          "Content-Type": "application/sdp",
        },
        body: offer.sdp ?? "",
      });
      if (!sdpRes.ok) {
        const t = await sdpRes.text().catch(() => "");
        throw new Error(`Realtime-Connect fehlgeschlagen (${sdpRes.status}): ${t.slice(0, 200)}`);
      }
      const answerSdp = await sdpRes.text();
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });

      startedAtRef.current = Date.now();
      setStatus("live");
    } catch (e: any) {
      console.error(e);
      setErrorMsg(e?.message ?? "Unbekannter Fehler beim Start");
      setStatus("error");
      teardown();
    }
  }

  function handleRealtimeEvent(e: MessageEvent) {
    let evt: any;
    try { evt = JSON.parse(e.data); } catch { return; }
    const at = Date.now() - startedAtRef.current;

    switch (evt.type) {
      case "conversation.item.input_audio_transcription.delta":
        userPartialRef.current += evt.delta ?? "";
        break;
      case "conversation.item.input_audio_transcription.completed": {
        const text = (evt.transcript ?? userPartialRef.current).trim();
        userPartialRef.current = "";
        if (text) setTurns((prev) => [...prev, { speaker: "user", text, at }]);
        break;
      }
      case "response.audio_transcript.delta":
      case "response.output_audio_transcript.delta":
        aiPartialRef.current += evt.delta ?? "";
        break;
      case "response.audio_transcript.done":
      case "response.output_audio_transcript.done": {
        const text = (evt.transcript ?? aiPartialRef.current).trim();
        aiPartialRef.current = "";
        if (text) setTurns((prev) => [...prev, { speaker: "ai", text, at }]);
        break;
      }
      case "error":
        console.error("realtime error", evt);
        toast.error(`Realtime: ${evt.error?.message ?? "Fehler"}`);
        break;
    }
  }

  function toggleMute() {
    const track = localStreamRef.current?.getAudioTracks()?.[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  }

  async function endCall() {
    const durationSec = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
    const finalTurns = turnsRef.current;
    teardown();
    setStatus("ended");
    setEvaluating(true);
    try {
      const vm = computeVoiceMetrics(
        finalTurns.map((t) => ({ speaker: t.speaker, text: t.text, durationSec: undefined })),
      );
      const res = await finalize({
        data: {
          sessionId,
          transcript: finalTurns.map((t) => ({ speaker: t.speaker, text: t.text, at: Math.max(0, t.at) })),
          durationSec,
          voiceMetrics: vm,
        },
      });
      setEvaluation(res.evaluation);
    } catch (e: any) {
      console.error(e);
      toast.error("Auswertung fehlgeschlagen: " + (e?.message ?? ""));
    } finally {
      setEvaluating(false);
    }
  }

  const mins = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const secs = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="mx-auto w-full px-4 sm:px-6 max-w-4xl py-6 space-y-5">
      <div className="flex items-center justify-between">
        <Link to="/sparring/new">
          <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4 mr-1" /> Zurück</Button>
        </Link>
        <Badge variant={status === "live" ? "default" : "secondary"} className="font-mono">
          {status === "live" ? `LIVE · ${mins}:${secs}` : status.toUpperCase()}
        </Badge>
      </div>

      {status === "idle" && (
        <Card className="p-8 text-center space-y-4">
          <Volume2 className="h-12 w-12 mx-auto text-primary" />
          <h2 className="text-xl font-semibold">Bereit für das Sparring?</h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Klick auf Start. Dein Browser fragt nach Mikrofonzugriff. Sprich natürlich – die KI antwortet in der Rolle.
          </p>
          <div className="text-xs text-muted-foreground bg-muted/50 border border-border rounded-md px-3 py-2 max-w-md mx-auto">
            💡 <strong>Tipp für sauberen Redefluss:</strong> Nutze Kopfhörer oder ein Headset. Bei Lautsprechern kann die KI sich selbst hören und ihren Satz abbrechen.
          </div>
          <Button size="lg" onClick={startCall}>
            <Mic className="h-4 w-4 mr-2" /> Sparring starten
          </Button>
        </Card>
      )}


      {status === "connecting" && (
        <Card className="p-8 text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-3 text-primary" />
          <p className="text-sm">Verbindung zur KI wird aufgebaut …</p>
        </Card>
      )}

      {status === "error" && (
        <Card className="p-6 space-y-3 border-destructive/50">
          <div className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" />
            <span className="font-medium">Verbindungsfehler</span>
          </div>
          <p className="text-sm text-muted-foreground">{errorMsg}</p>
          <Button onClick={startCall}>Erneut versuchen</Button>
        </Card>
      )}

      {(status === "live" || status === "ended") && (
        <Card className="p-4 max-h-[50vh] overflow-y-auto">
          {turns.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">Warte auf erste Wortmeldung …</p>
          ) : (
            <ul className="space-y-3">
              {turns.map((t, i) => (
                <li key={i} className={`flex ${t.speaker === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                    t.speaker === "user" ? "bg-primary text-primary-foreground" : "bg-muted"
                  }`}>
                    <div className="text-[10px] uppercase opacity-70 mb-0.5">
                      {t.speaker === "user" ? "Du" : "KI"}
                    </div>
                    {t.text}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {status === "live" && (
        <div className="flex justify-center gap-3">
          <Button variant="outline" size="lg" onClick={toggleMute}>
            {muted ? <MicOff className="h-4 w-4 mr-2" /> : <Mic className="h-4 w-4 mr-2" />}
            {muted ? "Stumm" : "Aktiv"}
          </Button>
          <Button variant="destructive" size="lg" onClick={endCall}>
            <PhoneOff className="h-4 w-4 mr-2" /> Sparring beenden
          </Button>
        </div>
      )}

      {status === "ended" && evaluating && (
        <Card className="p-6 flex items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 mr-2 animate-spin" /> Auswertung läuft …
        </Card>
      )}

      {status === "ended" && evaluation && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-lg font-semibold flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              Auswertung
            </div>
            <Badge className="text-base font-mono">{evaluation.overall_score}/100</Badge>
          </div>

          {evaluation.scores && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {Object.entries(evaluation.scores).map(([k, v]) => (
                <div key={k} className="p-2 rounded border text-center">
                  <div className="text-[10px] uppercase text-muted-foreground">{k.replace(/_/g, " ")}</div>
                  <div className="text-base font-semibold font-mono">{String(v)}</div>
                </div>
              ))}
            </div>
          )}

          {Array.isArray(evaluation.strengths) && evaluation.strengths.length > 0 && (
            <div>
              <div className="text-sm font-medium mb-1.5 text-emerald-700 dark:text-emerald-400">Stärken</div>
              <ul className="text-sm space-y-1 list-disc pl-5">
                {evaluation.strengths.map((s: string, i: number) => <li key={i}>{s}</li>)}
              </ul>
            </div>
          )}

          {Array.isArray(evaluation.improvements) && evaluation.improvements.length > 0 && (
            <div>
              <div className="text-sm font-medium mb-1.5 text-amber-700 dark:text-amber-400">Verbesserungen</div>
              <ul className="text-sm space-y-1 list-disc pl-5">
                {evaluation.improvements.map((s: string, i: number) => <li key={i}>{s}</li>)}
              </ul>
            </div>
          )}

          {evaluation.next_step && (
            <div className="p-3 rounded bg-primary/5 border border-primary/20 text-sm">
              <span className="font-medium">Nächster Schritt: </span>{evaluation.next_step}
            </div>
          )}

          {evaluation.summary && (
            <p className="text-sm text-muted-foreground italic">{evaluation.summary}</p>
          )}

          <div className="flex gap-2 pt-2">
            <Button variant="outline" onClick={() => navigate({ to: "/sparring/new" })}>
              Neue Session
            </Button>
            <Link to="/sparring/analytics">
              <Button variant="ghost">Zu den Analytics</Button>
            </Link>
          </div>
        </Card>
      )}

      <audio ref={remoteAudioRef} hidden />
    </div>
  );
}
