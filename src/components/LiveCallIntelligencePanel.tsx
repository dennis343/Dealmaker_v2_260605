// Live-Coach (Live-Gesprächsradar)
//
// Records audio in 15s chunks while a call is in progress and asks the
// `live-call-intelligence` edge function to (1) transcribe the new chunk,
// (2) emit a structured coaching snapshot. Renders the snapshot as a
// compact panel with KPIs, signals, next best action, suggested phrase
// and a live timeline.
//
// Compliance: framed as "Wirkungseinschätzung", never as objective emotion
// recognition. Users can toggle the live hints off at any time.
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  Activity, Mic, Square, Loader2, ShieldAlert, TrendingUp, TrendingDown,
  Sparkles, AlertTriangle, FileDown, NotebookPen,
} from "lucide-react";
import { toast } from "sonner";
import jsPDF from "jspdf";
import {
  matchPlaybookEntryClient,
  buildCustomerWindowClient,
  type PlaybookEntryClient,
  type PlaybookMatchClient,
} from "@/lib/playbook-matcher";
import { CallScriptTeleprompter } from "@/components/CallScriptTeleprompter";

const INTERVAL_MS = 15000; // 15s analysis cadence

export type LiveSnapshot = {
  id?: string;
  ts_seconds: number;
  conversation_quality_score: number | null;
  closing_probability: number | null;
  appointment_probability: number | null;
  resistance_level: number | null;
  stress_indicator_level: number | null;
  positive_signal_level: number | null;
  seller_dominance: number | null;
  customer_openness: number | null;
  detected_signals: string[];
  detected_objection?: string | null;
  detected_buying_signal?: string | null;
  current_risk?: string | null;
  recommended_action?: string | null;
  suggested_phrase?: string | null;
  confidence: number | null;
  explanation?: string | null;
  transcript_delta?: string | null;
  uncertainty_detected?: boolean | null;
  uncertainty_phrase?: string | null;
  uncertainty_confidence?: number | null;
  conversation_stalled?: boolean | null;
  stall_duration_sec?: number | null;
  personality_signals?: { observed_style?: string | null; pace?: string | null; new_signal?: string | null; confidence?: number | null } | null;
  proactive_hint?: string | null;
  created_at?: string;
};

interface Props {
  organizationId: string;
  caseId?: string | null;
  contactId?: string | null;
  recordingId?: string | null;
  /** Auto-enable + start recording on mount (used by floating overlay during active calls). */
  autoStart?: boolean;
  /** Hide the privacy footer (already shown by the host overlay). */
  compact?: boolean;
  /** Stable session key — when supplied, the panel persists snapshots under this key and restores prior snapshots/transcript on mount (resume after refresh/minimize). */
  sessionKey?: string;
  /** Optional callback fired after the user finalises the call (summary saved). */
  onFinalized?: () => void;
  /** Optional: existing call_activities row id, so finalize updates that row
   * (duration + AI summary as note) instead of leaving it as „Anruf gestartet". */
  callActivityId?: string | null;
  /** Vor dem Anruf gewähltes Skript — wird an den Teleprompter weitergereicht. */
  scriptIdOverride?: string | null;
}

function formatTs(s: number) {
  const m = Math.floor(s / 60); const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function blobToB64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => {
      const s = String(r.result);
      const i = s.indexOf(",");
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function LiveCallIntelligencePanel({ organizationId, caseId, contactId, recordingId, autoStart, compact, sessionKey, onFinalized, callActivityId, scriptIdOverride }: Props) {
  const [enabled, setEnabled] = useState(!!autoStart);
  const [running, setRunning] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [snapshots, setSnapshots] = useState<LiveSnapshot[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [lastError, setLastError] = useState<string | null>(null);
  const [skipCount, setSkipCount] = useState(0);
  const [staleSeconds, setStaleSeconds] = useState(0);
  const [audioDebug, setAudioDebug] = useState({ state: "wartet", lastChunkBytes: 0, sentChunks: 0, lastAt: null as string | null, source: "Browser-Mikrofon" });
  const [restored, setRestored] = useState(false);
  const [playbookMatch, setPlaybookMatch] = useState<{
    id: string; objection_type: string; trigger_matched: string;
    primary_response: string | null; responses: string[]; playbook_name?: string | null;
    source?: "client" | "server";
  } | null>(null);

  const sessionKeyRef = useRef<string>(sessionKey ?? "");
  const pbEntriesRef = useRef<PlaybookEntryClient[]>([]);
  const interimTranscriptRef = useRef<string>("");
  const speechRecRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunkBufferRef = useRef<BlobPart[]>([]);
  // v0.493 — Robustheits-Buffer: Audio, das wegen Timeout/Netzfehler nicht
  // ausgewertet werden konnte, wird hier vorgehalten und beim nächsten Versuch
  // erneut mitgesendet, statt verloren zu gehen.
  const carryBufferRef = useRef<BlobPart[]>([]);
  const carryBytesRef = useRef<number>(0);
  const retryTimeoutRef = useRef<number | null>(null);
  const consecutiveFailuresRef = useRef<number>(0);
  const analyzingRef = useRef(false);
  const intervalRef = useRef<number | null>(null);
  const tickRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const lastSuccessAtRef = useRef<number>(0);

  const last = snapshots[snapshots.length - 1];
  const prev = snapshots[snapshots.length - 2];

  useEffect(() => () => stopRecording(), []); // cleanup on unmount

  // Resume: when a sessionKey is supplied, fetch prior snapshots/transcript so the
  // panel can pick up where it left off after refresh, navigation or minimize.
  useEffect(() => {
    if (!sessionKey || restored) return;
    sessionKeyRef.current = sessionKey;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("live_call_intelligence_snapshots")
        .select("*")
        .eq("session_key", sessionKey)
        .order("ts_seconds", { ascending: true })
        .limit(120);
      if (cancelled) return;
      if (!error && data && data.length > 0) {
        const rows = data as unknown as LiveSnapshot[];
        setSnapshots(rows.slice(-30));
        const tx = rows.map((r) => r.transcript_delta).filter(Boolean).join("\n");
        if (tx) setTranscript(tx);
      }
      setRestored(true);
    })();
    return () => { cancelled = true; };
  }, [sessionKey, restored]);

  // Auto-start when requested (e.g. floating overlay during an active call)
  useEffect(() => {
    if (autoStart && enabled && !running) {
      startRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, enabled]);

  async function startRecording() {
    try {
      // Use the call-scoped session key when supplied, so resumed sessions keep
      // appending snapshots to the same intelligence session.
      sessionKeyRef.current = sessionKeyRef.current || sessionKey || `${crypto.randomUUID()}`;
      // Only reset state when this is a fresh session (no resume payload).
      if (snapshots.length === 0) {
        setTranscript("");
      }
      setLastError(null);
      setSkipCount(0);
      setStaleSeconds(0);
      lastSuccessAtRef.current = Date.now();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported?.("audio/webm") ? "audio/webm" : undefined;
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = mr;
      chunkBufferRef.current = [];
      setAudioDebug((d) => ({ ...d, state: "nimmt auf", lastChunkBytes: 0, sentChunks: 0, lastAt: null }));
      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunkBufferRef.current.push(e.data);
      };
      mr.start(1000);
      startedAtRef.current = Date.now();
      setElapsed(0);
      tickRef.current = window.setInterval(() => {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
        if (lastSuccessAtRef.current) {
          setStaleSeconds(Math.floor((Date.now() - lastSuccessAtRef.current) / 1000));
        }
      }, 1000);
      intervalRef.current = window.setInterval(() => analyzeNow(false), INTERVAL_MS);
      setRunning(true);
    } catch (e: any) {
      setAudioDebug((d) => ({ ...d, state: "Mikrofon blockiert" }));
      toast.error("Mikrofonzugriff verweigert: " + (e?.message ?? ""));
    }
  }

  function stopRecording() {
    setRunning(false);
    if (intervalRef.current) { window.clearInterval(intervalRef.current); intervalRef.current = null; }
    if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; }
    if (retryTimeoutRef.current) { window.clearTimeout(retryTimeoutRef.current); retryTimeoutRef.current = null; }
    const sr = speechRecRef.current;
    speechRecRef.current = null;
    try { if (sr) { sr.onend = null; sr.onresult = null; sr.onerror = null; sr.abort?.(); sr.stop?.(); } } catch { /* noop */ }
    try { recorderRef.current?.state !== "inactive" && recorderRef.current?.stop(); } catch { /* noop */ }
    streamRef.current?.getTracks().forEach((t) => { try { t.stop(); } catch { /* noop */ } });
    recorderRef.current = null;
    streamRef.current = null;
    chunkBufferRef.current = [];
    carryBufferRef.current = [];
    carryBytesRef.current = 0;
    consecutiveFailuresRef.current = 0;
    setAudioDebug((d) => ({ ...d, state: "gestoppt" }));
  }

  // Robustheit: Audio darf bei Fehlern nicht verloren gehen.
  // - Carry-Buffer hält bis zu ~60s Audio aus fehlgeschlagenen Versuchen vor.
  // - Bei transientem Fehler (Timeout / Netz / Rate-Limit / kein Tool-Call)
  //   schedulen wir einen schnellen Retry in 5s statt auf den nächsten 15s-Tick
  //   zu warten — so „resumed" das System ohne Lücke.
  const TRANSIENT_ERRORS = new Set([
    "ai_timeout", "ai_network_error", "ai_rate_limited",
    "no_tool_call", "ai_error",
  ]);
  const MAX_CARRY_BYTES = 4_500_000;
  const RETRY_DELAY_MS = 5_000;

  function scheduleRetry() {
    if (retryTimeoutRef.current) window.clearTimeout(retryTimeoutRef.current);
    const n = consecutiveFailuresRef.current;
    const delay = Math.min(RETRY_DELAY_MS + n * 2_500, 15_000);
    retryTimeoutRef.current = window.setTimeout(() => {
      retryTimeoutRef.current = null;
      void analyzeNow(false);
    }, delay) as unknown as number;
  }

  async function analyzeNow(manual: boolean) {
    if (analyzingRef.current) return;
    const mr = recorderRef.current;
    if (!mr || mr.state === "inactive") return;
    if (chunkBufferRef.current.length === 0 && carryBufferRef.current.length === 0) {
      try { mr.requestData(); } catch { /* noop */ }
      await new Promise((r) => setTimeout(r, 250));
    }
    const combinedParts: BlobPart[] = [...carryBufferRef.current, ...chunkBufferRef.current];
    chunkBufferRef.current = [];
    if (combinedParts.length === 0) {
      if (manual) toast.message("Noch keine Audiodaten — bitte kurz weitersprechen.");
      return;
    }
    const chunkBlob = new Blob(combinedParts, { type: "audio/webm" });
    setAudioDebug((d) => ({ ...d, lastChunkBytes: chunkBlob.size, lastAt: new Date().toLocaleTimeString("de-DE") }));
    if (chunkBlob.size < 4000) {
      if (chunkBlob.size <= MAX_CARRY_BYTES) {
        carryBufferRef.current = combinedParts;
        carryBytesRef.current = chunkBlob.size;
      } else {
        carryBufferRef.current = [];
        carryBytesRef.current = 0;
      }
      setSkipCount((n) => n + 1);
      if (manual) toast.message("Audio zu leise/kurz — übersprungen.");
      return;
    }
    analyzingRef.current = true;
    setAnalyzing(true);
    let restored = false;
    try {
      const audio_base64 = await blobToB64(chunkBlob);
      const ts = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const { data, error } = await supabase.functions.invoke("live-call-intelligence", {
        body: {
          organization_id: organizationId,
          session_key: sessionKeyRef.current,
          audio_base64,
          audio_format: "webm",
          prior_transcript: transcript,
          prior_snapshot: last ?? null,
          prior_snapshots: snapshots.slice(-3),
          ts_seconds: ts,
          recording_id: recordingId ?? null,
          case_id: caseId ?? null,
        },
      });
      if (error) throw error;
      const payload = data as { ok?: boolean; error_code?: string; snapshot?: LiveSnapshot; playbook_match?: any } | null;
      const snap = payload?.snapshot;
      const transient = payload?.ok === false && TRANSIENT_ERRORS.has(payload?.error_code ?? "");
      if (transient) {
        if (chunkBlob.size <= MAX_CARRY_BYTES) {
          carryBufferRef.current = combinedParts;
          carryBytesRef.current = chunkBlob.size;
          restored = true;
        }
        consecutiveFailuresRef.current += 1;
        setLastError(humanizeError(payload?.error_code) + " — wird automatisch wiederholt.");
        scheduleRetry();
      } else {
        carryBufferRef.current = [];
        carryBytesRef.current = 0;
        consecutiveFailuresRef.current = 0;
        if (snap) {
          setAudioDebug((d) => ({ ...d, state: snap.transcript_delta ? "Transkript erkannt" : "Audio gesendet, kein Text erkannt", sentChunks: d.sentChunks + 1 }));
          setSnapshots((s) => [...s, snap].slice(-30));
          if (snap.transcript_delta) setTranscript((t) => (t ? t + "\n" : "") + snap.transcript_delta);
        }
        if (payload?.playbook_match) setPlaybookMatch({ ...payload.playbook_match, source: "server" });
        if (payload?.ok === false) {
          setLastError(humanizeError(payload.error_code));
          if (manual) toast.warning(humanizeError(payload.error_code));
        } else {
          setLastError(null);
          lastSuccessAtRef.current = Date.now();
          setStaleSeconds(0);
        }
      }
    } catch (e: any) {
      console.error("live-intelligence error", e);
      if (!restored && chunkBlob.size <= MAX_CARRY_BYTES) {
        carryBufferRef.current = combinedParts;
        carryBytesRef.current = chunkBlob.size;
      }
      consecutiveFailuresRef.current += 1;
      setLastError("Verbindungsfehler — Auswertung wird automatisch wiederholt.");
      scheduleRetry();
      if (manual) toast.error("Live-Auswertung nicht erreichbar — Wiederholung läuft.");
    } finally {
      analyzingRef.current = false;
      setAnalyzing(false);
    }
  }

  async function saveAsNote() {
    if (!caseId) {
      toast.error("Diese Sitzung ist keinem Lead zugeordnet — Notiz nicht möglich.");
      return;
    }
    if (snapshots.length === 0) {
      toast.message("Noch keine Snapshots zum Übernehmen.");
      return;
    }
    const text = buildSummaryText({ elapsed, snapshots, transcript });
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("notes").insert({
      organization_id: organizationId,
      case_id: caseId,
      note_text: text,
      user_id: user?.id ?? null,
      visibility: "normal" as const,
    });
    if (error) toast.error("Notiz konnte nicht gespeichert werden: " + error.message);
    else toast.success("Live-Gesprächsradar als Notiz gespeichert.");
  }

  /**
   * Stop recording, ask the server to write a structured AI summary (next-best
   * action, detected resistance/emotion indicators, follow-up tasks) and persist
   * it as a note + suggested follow-up tasks on the linked lead. Used when the
   * user clicks "Beenden & zusammenfassen" or closes the floating overlay.
   */
  async function finalizeAndSummarize(): Promise<boolean> {
    if (summarizing) return false;
    setSummarizing(true);
    try {
      // flush one final analysis if there is buffered audio
      try { await analyzeNow(false); } catch { /* noop */ }
      stopRecording();
      const { data, error } = await supabase.functions.invoke("summarize-live-call", {
        body: {
          organization_id: organizationId,
          session_key: sessionKeyRef.current,
          case_id: caseId ?? null,
          contact_id: contactId ?? null,
          duration_seconds: elapsed,
          call_activity_id: callActivityId ?? null,
        },
      });
      if (error) throw error;
      const payload = data as { ok?: boolean; note_id?: string; tasks_created?: number; error?: string } | null;
      if (payload?.ok === false) {
        toast.error(payload.error ?? "Zusammenfassung fehlgeschlagen.");
        return false;
      }
      const tasks = payload?.tasks_created ?? 0;
      toast.success(
        tasks > 0
          ? `Zusammenfassung gespeichert · ${tasks} Folgeaufgabe${tasks === 1 ? "" : "n"} angelegt.`
          : "Zusammenfassung als Notiz gespeichert.",
      );
      onFinalized?.();
      return true;
    } catch (e: any) {
      console.error("summarize-live-call failed", e);
      toast.error("Zusammenfassung konnte nicht erstellt werden.");
      return false;
    } finally {
      setSummarizing(false);
    }
  }

  // Expose finalize via a custom event so the floating overlay's close button
  // can request a summary without needing imperative refs.
  useEffect(() => {
    if (!sessionKey) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { sessionKey?: string } | undefined;
      if (!detail?.sessionKey || detail.sessionKey !== sessionKey) return;
      void finalizeAndSummarize();
    };
    window.addEventListener("live-call:finalize", handler as EventListener);
    return () => window.removeEventListener("live-call:finalize", handler as EventListener);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey, snapshots.length, elapsed, transcript]);

  function exportPdf() {
    if (snapshots.length === 0) { toast.message("Noch keine Snapshots zum Exportieren."); return; }
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const w = doc.internal.pageSize.getWidth();
    let y = 48;
    doc.setFont("helvetica", "bold"); doc.setFontSize(16);
    doc.text("Live-Gesprächsradar — Sitzungsbericht", 48, y); y += 22;
    doc.setFont("helvetica", "normal"); doc.setFontSize(10);
    doc.text(`Erstellt: ${new Date().toLocaleString("de-DE")}`, 48, y); y += 14;
    doc.text(`Dauer: ${formatTs(elapsed)}   Snapshots: ${snapshots.length}`, 48, y); y += 20;

    const avg = (k: keyof LiveSnapshot) => {
      const xs = snapshots.map((s) => s[k]).filter((v): v is number => typeof v === "number");
      return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : "—";
    };
    doc.setFont("helvetica", "bold"); doc.text("Mittelwerte", 48, y); y += 14;
    doc.setFont("helvetica", "normal");
    ([
      ["Gesprächsqualität", avg("conversation_quality_score")],
      ["Closing-Wahrscheinlichkeit", avg("closing_probability")],
      ["Termin-Wahrscheinlichkeit", avg("appointment_probability")],
      ["Widerstandsindikator", avg("resistance_level")],
      ["Stressindikator", avg("stress_indicator_level")],
      ["Verkäufer-Dominanz", avg("seller_dominance")],
    ] as const).forEach(([k, v]) => { doc.text(`${k}: ${v}`, 60, y); y += 12; });
    y += 8;

    doc.setFont("helvetica", "bold"); doc.text("Empfehlungen (Timeline)", 48, y); y += 14;
    doc.setFont("helvetica", "normal");
    snapshots.forEach((s) => {
      const line = `${formatTs(s.ts_seconds)}  ${s.recommended_action ?? s.current_risk ?? "—"}`;
      const wrapped = doc.splitTextToSize(line, w - 96);
      if (y + wrapped.length * 12 > 800) { doc.addPage(); y = 48; }
      doc.text(wrapped, 48, y); y += wrapped.length * 12 + 2;
    });

    if (transcript) {
      doc.addPage(); y = 48;
      doc.setFont("helvetica", "bold"); doc.text("Transkript (gekürzt)", 48, y); y += 16;
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      const wrapped = doc.splitTextToSize(transcript.slice(-6000), w - 96);
      wrapped.forEach((ln: string) => {
        if (y > 800) { doc.addPage(); y = 48; }
        doc.text(ln, 48, y); y += 11;
      });
    }

    doc.setFontSize(8); doc.setTextColor(120);
    doc.text("KI-gestützte Wirkungseinschätzung — keine objektive Emotionserkennung, keine Diagnose.", 48, 820);

    doc.save(`live-gespraechsradar_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.pdf`);
  }

  // Load active playbook entries once per organization for instant client-side
  // matching (sub-second hint before the 15s AI snapshot lands).
  useEffect(() => {
    if (!organizationId) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("playbook_entries")
        .select("id, organization_id, playbook_id, objection_type, trigger_phrases, responses, status, playbooks!inner(id, name, status)")
        .eq("organization_id", organizationId)
        .eq("status", "active")
        .eq("playbooks.status", "active");
      if (cancelled || error || !data) return;
      pbEntriesRef.current = (data as any[]).map((e) => ({
        ...e,
        responses: Array.isArray(e.responses)
          ? e.responses
          : (typeof e.responses === "string" ? (() => { try { const v = JSON.parse(e.responses); return Array.isArray(v) ? v : []; } catch { return []; } })() : []),
        trigger_phrases: Array.isArray(e.trigger_phrases) ? e.trigger_phrases : [],
      })) as PlaybookEntryClient[];
    })();
    return () => { cancelled = true; };
  }, [organizationId]);

  // Run client-side matcher whenever the rolling transcript changes.
  useEffect(() => {
    if (!pbEntriesRef.current.length) return;
    if (!transcript) return;
    const win = buildCustomerWindowClient(transcript.slice(-600));
    const m = matchPlaybookEntryClient(pbEntriesRef.current, win);
    if (!m) return;
    setPlaybookMatch((cur) => {
      if (cur && cur.source === "server" && cur.id === m.id) return cur; // server wins
      if (cur && cur.id === m.id) return cur;
      return { id: m.id, objection_type: m.objection_type, trigger_matched: m.trigger_matched, primary_response: m.primary_response, responses: m.responses, playbook_name: m.playbook_name, source: "client" };
    });
  }, [transcript]);

  // Live interim transcription via Web Speech API (Chrome/Edge). When available,
  // every interim utterance feeds the client-side matcher → hint appears within
  // ~500ms of the customer speaking, long before the 15s AI cycle completes.
  useEffect(() => {
    if (!running) return;
    const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return; // unsupported (Safari, Firefox) — fall back to 15s cycle
    try {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "de-DE";
      rec.onresult = (ev: any) => {
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          interim += " " + ev.results[i][0].transcript;
        }
        interimTranscriptRef.current = (interimTranscriptRef.current + " " + interim).slice(-1200);
        if (!pbEntriesRef.current.length) return;
        const win = buildCustomerWindowClient(interimTranscriptRef.current);
        const match = matchPlaybookEntryClient(pbEntriesRef.current, win);
        if (!match) return;
        setPlaybookMatch((cur) => {
          if (cur && cur.source === "server" && cur.id === match.id) return cur;
          if (cur && cur.id === match.id) return cur;
          return { id: match.id, objection_type: match.objection_type, trigger_matched: match.trigger_matched, primary_response: match.primary_response, responses: match.responses, playbook_name: match.playbook_name, source: "client" };
        });
      };
      rec.onerror = () => { /* ignore — instant matching is best-effort */ };
      rec.onend = () => {
        // Only auto-restart while the recorder is still active. Without this
        // guard, stopping the call leaves SpeechRecognition restarting itself,
        // which keeps the browser tab's microphone indicator on indefinitely.
        if (speechRecRef.current === rec && running) {
          try { rec.start(); } catch { /* noop */ }
        }
      };
      speechRecRef.current = rec;
      rec.start();
    } catch { /* noop */ }
    return () => {
      const rec = speechRecRef.current;
      speechRecRef.current = null; // prevents onend auto-restart
      try { if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; rec.abort?.(); rec.stop?.(); } } catch { /* noop */ }
    };
  }, [running]);

  const hints = useMemo(() => buildLiveHints(last), [last]);

  if (!enabled) {
    return (
      <Card className="p-4 space-y-3 border-dashed">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            <h3 className="font-medium text-sm">Live-Gesprächsradar</h3>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Live-Gesprächsradar aktivieren" />
        </div>
        <p className="text-xs text-muted-foreground">
          KI-gestützte Wirkungseinschätzung während des Gesprächs (Closing-Wahrscheinlichkeit,
          Widerstand, Stressindikatoren, nächste beste Aktion). Aktivieren erfordert Mikrofonzugriff und
          dokumentierte Einwilligung des Gesprächspartners.
        </p>
      </Card>
    );
  }

  return (
    <Card className={compact ? "p-2 space-y-2" : "p-3 sm:p-4 space-y-3"}>
      <div className="flex flex-col gap-2">
        {/* Status-Zeile: Titel + Live-Indikatoren — bricht auf Mobile sauber um */}
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <Activity className="h-4 w-4 text-primary shrink-0" />
          <h3 className="font-medium text-sm">Live-Gesprächsradar</h3>
          {running && (
            <Badge variant="outline" className="font-mono text-[10px]">
              <span className="h-1.5 w-1.5 rounded-full bg-destructive animate-pulse mr-1.5" />
              {formatTs(elapsed)}
            </Badge>
          )}
          {analyzing && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          {lastError && (
            <Badge variant="destructive" className="text-[10px] gap-1 max-w-full whitespace-normal text-left">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span className="truncate">{lastError}</span>
            </Badge>
          )}
          {!lastError && running && staleSeconds > 30 && (
            <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-700">
              Letzte Auswertung vor {staleSeconds}s
            </Badge>
          )}
          {skipCount > 0 && (
            <Badge variant="secondary" className="text-[10px]">{skipCount} stille Chunks übersprungen</Badge>
          )}
        </div>

        {compact && running && (
          <details className="rounded-md border bg-muted/20 px-2.5 py-1.5 text-[11px]">
            <summary className="cursor-pointer select-none list-none text-muted-foreground">Audio-Debug · {audioDebug.state}</summary>
            <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
              <span>Quelle</span><span>{audioDebug.source}</span>
              <span>Letzter Chunk</span><span>{Math.round(audioDebug.lastChunkBytes / 1024)} KB</span>
              <span>Gesendet</span><span>{audioDebug.sentChunks}</span>
              <span>Letzter Versuch</span><span>{audioDebug.lastAt ?? "—"}</span>
            </div>
          </details>
        )}

        {/* Aktions-Zeile: vollbreite Buttons auf Mobile, kompakt mit Wrap auf Desktop.
            Wichtig: nichts schießt mehr horizontal über den Container hinaus. */}
        <div className="flex flex-wrap items-center gap-1.5 w-full">
          {!running ? (
            <Button size="sm" variant="outline" onClick={startRecording} className="h-8">
              <Mic className="h-3.5 w-3.5 mr-1.5" /> Starten
            </Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={() => analyzeNow(true)} disabled={analyzing} className="h-8">
                Jetzt analysieren
              </Button>
              <Button size="sm" variant="destructive" onClick={stopRecording} className="h-8">
                <Square className="h-3.5 w-3.5 mr-1.5" /> Stop
              </Button>
            </>
          )}
          <Switch checked={enabled} onCheckedChange={(v) => { if (!v) stopRecording(); setEnabled(v); }} />
          {snapshots.length > 0 && (
            <>
              <Button
                size="sm"
                variant="default"
                onClick={() => void finalizeAndSummarize()}
                disabled={summarizing}
                title="Anruf beenden, KI-Zusammenfassung & Folgeaufgaben erzeugen"
                className="h-8 ml-auto whitespace-nowrap"
              >
                {summarizing ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 mr-1.5" />}
                <span className="hidden sm:inline">Beenden &amp; zusammenfassen</span>
                <span className="sm:hidden">Beenden</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={saveAsNote} title="Aktuellen Stand als Notiz speichern" className="h-8 px-2">
                <NotebookPen className="h-3.5 w-3.5 sm:mr-1.5" />
                <span className="hidden sm:inline">Notiz</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={exportPdf} title="Als PDF exportieren" className="h-8 px-2">
                <FileDown className="h-3.5 w-3.5 sm:mr-1.5" />
                <span className="hidden sm:inline">PDF</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Health */}
      <CallHealth snapshot={last} prev={prev} />

      {/* Live-Skript (Teleprompter) — auf Mobile/Compact zuoberst, damit der Fokus
          klar auf dem Skript liegt. Indikatoren landen darunter und sind einklappbar. */}
      {compact && (
        <CallScriptTeleprompter
          organizationId={organizationId}
          caseId={caseId}
          contactId={contactId}
          customerWindow={transcript.split("\n").slice(-3).join(" ")}
          scriptIdOverride={scriptIdOverride ?? null}
        />
      )}

      {/* Score grid — kompakt (2 Spalten, Mini-Bars, einklappbar) auf Mobile/Compact,
          klassisches Raster auf Desktop. */}
      {compact ? (
        <details className="group rounded-md border bg-muted/20">
          <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3 w-3" />
              <span className="font-medium">Indikatoren</span>
              {last && (
                <span className="font-mono tabular-nums text-foreground/70">
                  Q {last.conversation_quality_score ?? "—"} · C {last.closing_probability ?? "—"} · W {last.resistance_level ?? "—"} · S {last.stress_indicator_level ?? "—"}
                </span>
              )}
            </span>
            <span className="text-[10px] text-muted-foreground/70 group-open:hidden">tippen zum Aufklappen</span>
          </summary>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-2.5 pb-2 pt-1">
            <MiniScore label="Qualität" value={last?.conversation_quality_score} prev={prev?.conversation_quality_score} />
            <MiniScore label="Closing" value={last?.closing_probability} prev={prev?.closing_probability} />
            <MiniScore label="Termin" value={last?.appointment_probability} prev={prev?.appointment_probability} />
            <MiniScore label="Widerstand" value={last?.resistance_level} prev={prev?.resistance_level} invert />
            <MiniScore label="Stress" value={last?.stress_indicator_level} prev={prev?.stress_indicator_level} invert />
            <MiniScore label="Pos. Signale" value={last?.positive_signal_level} prev={prev?.positive_signal_level} />
            <MiniScore label="Dominanz" value={last?.seller_dominance} prev={prev?.seller_dominance} invert />
            <MiniScore label="Offenheit" value={last?.customer_openness} prev={prev?.customer_openness} />
          </div>
        </details>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <ScoreBar label="Gesprächsqualität" value={last?.conversation_quality_score} prev={prev?.conversation_quality_score} />
          <ScoreBar label="Closing" value={last?.closing_probability} prev={prev?.closing_probability} />
          <ScoreBar label="Termin" value={last?.appointment_probability} prev={prev?.appointment_probability} />
          <ScoreBar label="Widerstand" value={last?.resistance_level} prev={prev?.resistance_level} invert />
          <ScoreBar label="Stressindikatoren" value={last?.stress_indicator_level} prev={prev?.stress_indicator_level} invert />
          <ScoreBar label="Positive Signale" value={last?.positive_signal_level} prev={prev?.positive_signal_level} />
          <ScoreBar label="Verkäufer-Dominanz" value={last?.seller_dominance} prev={prev?.seller_dominance} invert />
          <ScoreBar label="Kunden-Offenheit" value={last?.customer_openness} prev={prev?.customer_openness} />
        </div>
      )}

      {/* Live hints derived from thresholds */}
      {hints.length > 0 && (
        <div className="space-y-1.5">
          {hints.map((h, i) => (
            <div key={i} className={`text-xs rounded-md border px-2.5 py-1.5 ${h.severity === "warn" ? "border-destructive/40 bg-destructive/5" : "border-primary/30 bg-primary/5"}`}>
              <span className="font-medium">{h.label}:</span> {h.text}
            </div>
          ))}
        </div>
      )}

      {/* Detected signals */}
      {last && last.detected_signals?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {last.detected_signals.slice(0, 5).map((s, i) => (
            <Badge key={i} variant="secondary" className="text-[10px] font-normal">{s}</Badge>
          ))}
          {last.detected_objection && last.detected_objection !== "none" && (
            <Badge variant="destructive" className="text-[10px] font-normal">Einwand: {last.detected_objection}</Badge>
          )}
          {last.detected_buying_signal && last.detected_buying_signal !== "none" && (
            <Badge className="text-[10px] font-normal">Kaufsignal: {last.detected_buying_signal}</Badge>
          )}
        </div>
      )}

      {/* Next best action */}
      {last?.recommended_action && (
        <div className="rounded-md border bg-muted/30 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase text-muted-foreground">
            <Sparkles className="h-3 w-3" /> Nächste beste Aktion
          </div>
          <p className="text-sm font-medium">{last.recommended_action}</p>
          {last.suggested_phrase && (
            <p className="text-xs italic text-muted-foreground">„{last.suggested_phrase}"</p>
          )}
          {typeof last.confidence === "number" && (
            <p className="text-[10px] text-muted-foreground">
              Confidence: {Math.round(last.confidence * 100)}%
              {last.confidence < 0.4 ? " — Signal unsicher, zu wenig Gesprächsdaten." : ""}
            </p>
          )}
        </div>
      )}

      {/* Unsicherheits-Karte */}
      {last?.uncertainty_detected && !last?.detected_objection && (
        <div className="rounded-md border-2 border-dashed p-3 space-y-1.5" style={{ borderColor: "#F59E0B", background: "color-mix(in oklab, #F59E0B 8%, transparent)" }}>
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase" style={{ color: "#B45309" }}>
            🤔 Zögern erkannt
            {typeof last.uncertainty_confidence === "number" && (
              <span className="ml-auto text-[10px]">{Math.round(last.uncertainty_confidence * 100)}%</span>
            )}
          </div>
          {last.uncertainty_phrase && <p className="text-sm italic">„{last.uncertainty_phrase}"</p>}
          {last.proactive_hint && (
            <p className="text-xs font-medium pt-1 border-t border-dashed" style={{ borderColor: "#F59E0B" }}>
              💡 {last.proactive_hint}
            </p>
          )}
        </div>
      )}

      {/* Gesprächsstau-Karte */}
      {last?.conversation_stalled && (
        <div className="rounded-md border p-3 space-y-1.5" style={{ borderColor: "#64748B", background: "color-mix(in oklab, #64748B 6%, transparent)" }}>
          <div className="flex items-center gap-1.5 text-xs font-medium uppercase" style={{ color: "#475569" }}>
            ⏸ Gespräch stockt
            {last.stall_duration_sec ? <span className="ml-auto text-[10px]">{last.stall_duration_sec}s still</span> : null}
          </div>
          {last.proactive_hint && <p className="text-sm">💬 {last.proactive_hint}</p>}
        </div>
      )}

      {/* Persönlichkeits-Badge */}
      {last?.personality_signals?.observed_style && (last.personality_signals.confidence ?? 0) > 0.3 && (
        <div className="flex items-center gap-2 text-[11px] rounded-md border bg-muted/40 px-2 py-1">
          <span>🧠</span>
          <span className="font-medium capitalize">{last.personality_signals.observed_style}</span>
          {last.personality_signals.pace && last.personality_signals.pace !== "unbekannt" && (
            <span className="text-muted-foreground">· {last.personality_signals.pace}</span>
          )}
          <span className="ml-auto text-muted-foreground">{Math.round((last.personality_signals.confidence ?? 0) * 100)}%</span>
        </div>
      )}

      {/* Live-Skript (Teleprompter) — Desktop-Position (auf Mobile bereits oben gerendert) */}
      {!compact && (
        <CallScriptTeleprompter
          organizationId={organizationId}
          caseId={caseId}
          contactId={contactId}
          customerWindow={transcript.split("\n").slice(-3).join(" ")}
          scriptIdOverride={scriptIdOverride ?? null}
        />
      )}

      {/* Playbook-Match (Live, Echtzeit auf das Gesagte des Kunden) */}
      {playbookMatch && (
        <div className="rounded-md border-2 border-primary/40 bg-primary/5 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase text-primary">
              <Sparkles className="h-3 w-3" /> Playbook-Antwort
              <Badge variant="outline" className="text-[9px]">{playbookMatch.objection_type}</Badge>
            </div>
            <button onClick={() => setPlaybookMatch(null)} className="text-[10px] text-muted-foreground hover:text-foreground">×</button>
          </div>
          <div className="text-[10px] text-muted-foreground">Erkannt: „{playbookMatch.trigger_matched}"{playbookMatch.playbook_name ? ` · ${playbookMatch.playbook_name}` : ""}</div>
          {playbookMatch.primary_response && (
            <p className="text-sm font-medium leading-snug">{playbookMatch.primary_response}</p>
          )}
          {playbookMatch.responses.length > 1 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">{playbookMatch.responses.length - 1} weitere Antwort(en)</summary>
              <ul className="mt-1 list-disc pl-5 space-y-0.5">
                {playbookMatch.responses.slice(1).map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </details>
          )}
          <div className="flex gap-1 pt-1">
            <Button size="sm" variant="ghost" className="h-6 text-[10px]"
              onClick={async () => {
                try {
                  await supabase.rpc("rate_playbook_entry" as any, { _entry_id: playbookMatch.id, _helpful: true });
                } catch { /* non-blocking */ }
                toast.success("Als hilfreich markiert");
              }}>👍 hilfreich</Button>
            <Button size="sm" variant="ghost" className="h-6 text-[10px]"
              onClick={async () => {
                try {
                  await supabase.rpc("rate_playbook_entry" as any, { _entry_id: playbookMatch.id, _helpful: false });
                } catch { /* non-blocking */ }
                setPlaybookMatch(null);
                toast.message("Als unpassend markiert");
              }}>👎 unpassend</Button>
          </div>
        </div>
      )}

      
      {snapshots.length > 0 && (
        <details className="group">
          <summary className="text-xs text-muted-foreground cursor-pointer select-none">Live-Timeline ({snapshots.length})</summary>
          <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto text-xs">
            {snapshots.slice().reverse().map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono text-muted-foreground tabular-nums w-12 shrink-0">{formatTs(s.ts_seconds)}</span>
                <span className="text-foreground">
                  {s.recommended_action ?? s.current_risk ?? s.explanation ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {!compact && (
        <div className="flex items-start gap-1.5 text-[10px] text-muted-foreground border-t pt-2">
          <ShieldAlert className="h-3 w-3 mt-0.5 shrink-0" />
          <span>
            Live-Coach ist eine KI-gestützte Wirkungseinschätzung auf Basis von Sprache,
            Transkript, Gesprächsverhalten und Kontext. Sie ist keine psychologische Diagnose und keine
            objektive Emotionserkennung. Aufzeichnung nur mit Einwilligung des Gesprächspartners.
          </span>
        </div>
      )}
    </Card>
  );
}

function CallHealth({ snapshot, prev }: { snapshot?: LiveSnapshot; prev?: LiveSnapshot }) {
  if (!snapshot) {
    return <p className="text-xs text-muted-foreground">Warte auf erste Auswertung …</p>;
  }
  const q = snapshot.conversation_quality_score ?? 0;
  const r = snapshot.resistance_level ?? 0;
  const status = q >= 65 && r < 50 ? "good" : q >= 45 && r < 70 ? "ok" : "risk";
  const color = status === "good" ? "bg-emerald-500" : status === "ok" ? "bg-amber-500" : "bg-destructive";
  const label = status === "good" ? "Gespräch läuft konstruktiv" : status === "ok" ? "Gespräch ist neutral, Nutzen schärfen" : "Gespräch in Schieflage";
  const trend = prev?.conversation_quality_score != null && q !== prev.conversation_quality_score
    ? (q > (prev.conversation_quality_score ?? 0) ? "up" : "down") : null;
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      <span className="font-medium">{label}</span>
      {trend === "up" && <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />}
      {trend === "down" && <TrendingDown className="h-3.5 w-3.5 text-destructive" />}
      {typeof snapshot.confidence === "number" && (
        <span className="text-xs text-muted-foreground ml-auto">Conf. {Math.round(snapshot.confidence * 100)}%</span>
      )}
    </div>
  );
}

function ScoreBar({ label, value, prev, invert }: { label: string; value: number | null | undefined; prev?: number | null | undefined; invert?: boolean }) {
  const v = typeof value === "number" ? Math.max(0, Math.min(100, value)) : null;
  const trend = v != null && typeof prev === "number" && prev !== v ? (v > prev ? "up" : "down") : null;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums flex items-center gap-1">
          {v ?? "—"}
          {trend === "up" && <TrendingUp className={`h-3 w-3 ${invert ? "text-destructive" : "text-emerald-600"}`} />}
          {trend === "down" && <TrendingDown className={`h-3 w-3 ${invert ? "text-emerald-600" : "text-destructive"}`} />}
        </span>
      </div>
      <Progress value={v ?? 0} className="h-1.5" />
    </div>
  );
}

/** Sehr kompakte Variante für die mobile Anrufansicht: einzeilig, Mini-Bar darunter. */
function MiniScore({ label, value, prev, invert }: { label: string; value: number | null | undefined; prev?: number | null | undefined; invert?: boolean }) {
  const v = typeof value === "number" ? Math.max(0, Math.min(100, value)) : null;
  const trend = v != null && typeof prev === "number" && prev !== v ? (v > prev ? "up" : "down") : null;
  const barColor = v == null
    ? "bg-muted-foreground/30"
    : invert
      ? (v > 65 ? "bg-destructive" : v > 40 ? "bg-amber-500" : "bg-emerald-500")
      : (v >= 65 ? "bg-emerald-500" : v >= 40 ? "bg-amber-500" : "bg-destructive");
  return (
    <div className="space-y-0.5 min-w-0">
      <div className="flex items-center justify-between gap-1 text-[10px] leading-tight">
        <span className="text-muted-foreground truncate">{label}</span>
        <span className="font-medium tabular-nums flex items-center gap-0.5 shrink-0">
          {v ?? "—"}
          {trend === "up" && <TrendingUp className={`h-2.5 w-2.5 ${invert ? "text-destructive" : "text-emerald-600"}`} />}
          {trend === "down" && <TrendingDown className={`h-2.5 w-2.5 ${invert ? "text-emerald-600" : "text-destructive"}`} />}
        </span>
      </div>
      <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
        <div className={`h-full ${barColor} transition-all`} style={{ width: `${v ?? 0}%` }} />
      </div>
    </div>
  );
}

function buildLiveHints(s?: LiveSnapshot): { label: string; text: string; severity: "warn" | "info" }[] {
  if (!s) return [];
  const out: { label: string; text: string; severity: "warn" | "info" }[] = [];
  const get = (n: number | null | undefined) => (typeof n === "number" ? n : 0);
  if (get(s.resistance_level) > 70) {
    out.push({ label: "Hoher Widerstand", text: "Nicht weiter argumentieren — Einwand anerkennen und Ursache klären.", severity: "warn" });
  }
  if (get(s.stress_indicator_level) > 65) {
    out.push({ label: "Stressindikatoren steigen", text: "Tempo rausnehmen, Sicherheit geben, nicht drücken.", severity: "warn" });
  }
  if (get(s.closing_probability) > 70 && get(s.resistance_level) < 45) {
    out.push({ label: "Closing-Fenster offen", text: "Verbindlichen nächsten Schritt vorschlagen.", severity: "info" });
  }
  if (get(s.appointment_probability) > 65) {
    out.push({ label: "Folgetermin realistisch", text: "Direkt zwei konkrete Terminalternativen anbieten.", severity: "info" });
  }
  if (get(s.seller_dominance) > 70) {
    out.push({ label: "Redeanteil zu hoch", text: "Stoppen und eine offene Frage stellen.", severity: "warn" });
  }
  if (get(s.positive_signal_level) > 70) {
    out.push({ label: "Interesse steigt", text: "Konkretisieren und nächsten Schritt sichern.", severity: "info" });
  }
  if (get(s.conversation_quality_score) > 0 && get(s.conversation_quality_score) < 45) {
    out.push({ label: "Gespräch verliert Struktur", text: "Kurz zusammenfassen und neu ausrichten.", severity: "warn" });
  }
  return out.slice(0, 3);
}

function humanizeError(code?: string): string {
  switch (code) {
    case "ai_timeout": return "Auswertung verzögert (Timeout) — wird erneut versucht.";
    case "ai_rate_limited": return "Rate-Limit erreicht — bitte kurz warten.";
    case "ai_no_credit": return "KI-Guthaben aufgebraucht — Auswertung pausiert.";
    case "no_tool_call": return "Kein strukturierter Snapshot — wird neu versucht.";
    case "ai_network_error": return "Netzwerkfehler bei der Auswertung.";
    case "ai_misconfigured": return "KI nicht konfiguriert.";
    default: return "Auswertung übersprungen.";
  }
}

function buildSummaryText(p: { elapsed: number; snapshots: LiveSnapshot[]; transcript: string }): string {
  const avg = (k: keyof LiveSnapshot) => {
    const xs = p.snapshots.map((s) => s[k]).filter((v): v is number => typeof v === "number");
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  };
  const lines: string[] = [];
  lines.push(`Live-Gesprächsradar — ${new Date().toLocaleString("de-DE")}`);
  lines.push(`Dauer: ${Math.floor(p.elapsed / 60)}:${String(p.elapsed % 60).padStart(2, "0")}, ${p.snapshots.length} Snapshots`);
  lines.push("");
  lines.push("KPI-Mittelwerte:");
  lines.push(`• Gesprächsqualität: ${avg("conversation_quality_score") ?? "—"}`);
  lines.push(`• Closing-Wahrscheinlichkeit: ${avg("closing_probability") ?? "—"}`);
  lines.push(`• Termin-Wahrscheinlichkeit: ${avg("appointment_probability") ?? "—"}`);
  lines.push(`• Widerstandsindikator: ${avg("resistance_level") ?? "—"}`);
  lines.push(`• Stressindikator: ${avg("stress_indicator_level") ?? "—"}`);
  lines.push(`• Verkäufer-Dominanz: ${avg("seller_dominance") ?? "—"}`);
  lines.push("");
  lines.push("Empfehlungen (Timeline):");
  for (const s of p.snapshots) {
    const t = `${Math.floor(s.ts_seconds / 60)}:${String(s.ts_seconds % 60).padStart(2, "0")}`;
    lines.push(`  ${t}  ${s.recommended_action ?? s.current_risk ?? "—"}`);
  }
  lines.push("");
  lines.push("Hinweis: KI-gestützte Wirkungseinschätzung, keine objektive Emotionserkennung, keine Diagnose.");
  return lines.join("\n");
}
