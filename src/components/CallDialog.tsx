import { useState, useRef, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Phone, Mic, Square, Loader2, Sparkles } from "lucide-react";
import { LiveCallIntelligencePanel } from "@/components/LiveCallIntelligencePanel";
import { toast } from "sonner";

type CallType = "opening" | "setting" | "closing";

const RESULTS: Record<CallType, { value: string; label: string; flags: Record<string, boolean> }[]> = {
  opening: [
    { value: "not_reached", label: "Nicht erreicht", flags: { was_reached: false } },
    { value: "gatekeeper", label: "Gatekeeper – nicht durchgestellt", flags: { was_reached: true, gatekeeper_reached: true, relevant_person_reached: false } },
    { value: "wrong_number", label: "Falsche Nummer", flags: { wrong_number: true } },
    { value: "not_responsible", label: "Nicht zuständig", flags: { was_reached: true, not_responsible: true } },
    { value: "interest", label: "Interesse – Termin vereinbart", flags: { was_reached: true, relevant_person_reached: true, interest_expressed: true, appointment_scheduled: true } },
    { value: "no_interest", label: "Kein Interesse", flags: { was_reached: true, relevant_person_reached: true, no_interest: true } },
    { value: "callback", label: "Rückruf gewünscht", flags: { was_reached: true, callback_requested: true } },
  ],
  setting: [
    { value: "not_reached", label: "Nicht erreicht", flags: { was_reached: false } },
    { value: "appointment", label: "Termin vereinbart", flags: { was_reached: true, appointment_scheduled: true } },
    { value: "no_interest", label: "Kein Interesse", flags: { was_reached: true, no_interest: true } },
    { value: "disqualified", label: "Disqualifiziert", flags: { was_reached: true, disqualified: true } },
    { value: "callback", label: "Rückruf gewünscht", flags: { was_reached: true, callback_requested: true } },
  ],
  closing: [
    { value: "no_show", label: "No-Show", flags: { was_reached: false } },
    { value: "won", label: "Mandat gewonnen", flags: { was_reached: true } },
    { value: "lost", label: "Verloren", flags: { was_reached: true } },
    { value: "follow_up", label: "Folgegespräch nötig", flags: { was_reached: true, callback_requested: true } },
  ],
};

interface Props {
  caseId: string;
  contactId?: string | null;
  organizationId: string;
  trigger?: React.ReactNode;
  defaultType?: CallType;
  /** Controlled mode: parent owns open-state */
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  /** Prefill duration (in minutes), e.g. from telephony API */
  initialDurationMinutes?: number;
  /** Optional pre-populated note (e.g. provider info) */
  initialNote?: string;
}

type RecState = "idle" | "recording" | "processing" | "ready" | "error";

function formatSec(s: number) {
  const m = Math.floor(s / 60); const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function CallDialog({ caseId, contactId, organizationId, trigger, defaultType = "opening", open: openProp, onOpenChange, initialDurationMinutes, initialNote }: Props) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [openInner, setOpenInner] = useState(false);
  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp! : openInner;
  const setOpen = (v: boolean) => { if (!isControlled) setOpenInner(v); onOpenChange?.(v); };
  const [callType, setCallType] = useState<CallType>(defaultType);
  const [result, setResult] = useState<string>("");
  const [duration, setDuration] = useState<string>("");
  const [note, setNote] = useState("");
  const [nextActionAt, setNextActionAt] = useState("");
  const [callbackRequested, setCallbackRequested] = useState(false);

  // Sync prefill values when dialog opens with new initial data
  useEffect(() => {
    if (open) {
      if (initialDurationMinutes !== undefined && initialDurationMinutes !== null && !duration) {
        setDuration(String(Math.max(1, Math.round(initialDurationMinutes))));
      }
      if (initialNote && !note) setNote(initialNote);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialDurationMinutes, initialNote]);


  // Audio transcription state
  const [recState, setRecState] = useState<RecState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [suggestion, setSuggestion] = useState<{
    summary?: string;
    key_points?: string[];
    next_actions?: string[];
    crm?: { next_step?: string; follow_up_in_days?: number; deal_temperature?: string };
  } | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRef.current && mediaRef.current.state !== "inactive") {
        mediaRef.current.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => stream.getTracks().forEach((t) => t.stop());
      mr.start();
      mediaRef.current = mr;
      startedAtRef.current = Date.now();
      setElapsed(0);
      timerRef.current = window.setInterval(() => {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 1000);
      setRecState("recording");
    } catch (e: any) {
      toast.error("Mikrofon-Zugriff verweigert: " + (e.message ?? ""));
      setRecState("error");
    }
  }

  async function stopAndProcess() {
    const mr = mediaRef.current;
    if (!mr) return;
    if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; }
    setRecState("processing");

    const stopped: Promise<Blob> = new Promise((res) => {
      mr.addEventListener("stop", () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        res(blob);
      }, { once: true });
    });
    mr.stop();
    const blob = await stopped;
    const durSec = Math.max(1, Math.floor((Date.now() - startedAtRef.current) / 1000));
    if (!duration) setDuration(String(Math.max(1, Math.round(durSec / 60))));

    try {
      const buf = await blob.arrayBuffer();
      const bytes = new Uint8Array(buf);
      // base64 in chunks to avoid stack overflow
      let bin = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const b64 = btoa(bin);

      const { data, error } = await supabase.functions.invoke("record-and-transcribe", {
        body: {
          case_id: caseId,
          contact_id: contactId ?? null,
          organization_id: organizationId,
          audio_base64: b64,
          mime_type: "audio/webm",
          duration_seconds: durSec,
        },
      });
      if (error) throw error;
      const recordingId = (data as any)?.recording_id;
      if (!recordingId) throw new Error("Keine Aufnahme-ID erhalten");

      // Poll for analysis (transcribe-recording chains summarize-call async)
      let analysis: any = null;
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const { data: a } = await supabase.from("call_analyses")
          .select("summary, key_points, next_actions, crm_suggestions")
          .eq("recording_id", recordingId).maybeSingle();
        if (a?.summary) { analysis = a; break; }
      }

      if (analysis) {
        setSuggestion({
          summary: analysis.summary,
          key_points: analysis.key_points ?? [],
          next_actions: analysis.next_actions ?? [],
          crm: analysis.crm_suggestions ?? {},
        });
        setRecState("ready");
        toast.success("Transkription & KI-Vorschlag fertig");
      } else {
        // At least transcript should exist
        const { data: tr } = await supabase.from("call_transcripts")
          .select("full_text").eq("recording_id", recordingId).maybeSingle();
        if (tr?.full_text) {
          setSuggestion({ summary: tr.full_text.slice(0, 1200), key_points: [], next_actions: [] });
          setRecState("ready");
          toast.message("Transkript bereit (Analyse läuft noch)");
        } else {
          setRecState("error");
          toast.error("Transkription dauert länger als erwartet");
        }
      }
    } catch (e: any) {
      console.error(e);
      setRecState("error");
      toast.error("Fehler bei Transkription: " + (e?.message ?? ""));
    }
  }

  // Track which next_actions the user wants to convert into real tasks
  const [selectedTodos, setSelectedTodos] = useState<Set<number>>(new Set());

  function toggleTodo(i: number) {
    setSelectedTodos((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i); else n.add(i);
      return n;
    });
  }

  function applySuggestion() {
    if (!suggestion) return;
    const parts: string[] = [];
    if (suggestion.summary) parts.push("📝 " + suggestion.summary);
    if (suggestion.key_points?.length) {
      parts.push("\nWesentliche Punkte:");
      parts.push(...suggestion.key_points.map((k) => "• " + k));
    }
    if (suggestion.next_actions?.length) {
      parts.push("\nVereinbarte To-dos / nächste Schritte:");
      parts.push(...suggestion.next_actions.map((k) => "→ " + k));
    }
    if (suggestion.crm?.next_step) {
      parts.push(`\nEmpfehlung: ${suggestion.crm.next_step}` +
        (suggestion.crm.follow_up_in_days ? ` (in ${suggestion.crm.follow_up_in_days} Tagen)` : ""));
    }
    const text = parts.join("\n");
    setNote((prev) => prev ? prev + "\n\n" + text : text);
    if (suggestion.crm?.follow_up_in_days && !nextActionAt) {
      const d = new Date(Date.now() + suggestion.crm.follow_up_in_days * 86400_000);
      setNextActionAt(d.toISOString().slice(0, 16));
    }
    toast.success("Vorschlag in Notiz übernommen");
  }

  async function createSelectedTasks() {
    if (!suggestion?.next_actions?.length || selectedTodos.size === 0) return;
    const followUpDays = suggestion.crm?.follow_up_in_days ?? 3;
    const dueAt = new Date(Date.now() + followUpDays * 86400_000).toISOString();
    const rows = Array.from(selectedTodos).map((i) => ({
      organization_id: organizationId,
      case_id: caseId,
      contact_id: contactId ?? null,
      assigned_to: user?.id ?? null,
      created_by: user?.id ?? null,
      title: suggestion.next_actions![i].slice(0, 200),
      description: `Aus Anrufanalyse übernommen.`,
      due_at: dueAt,
      type: "follow_up" as const,
      priority: "medium" as const,
    }));
    const { error } = await supabase.from("tasks").insert(rows);
    if (error) { toast.error("Aufgaben konnten nicht angelegt werden: " + error.message); return; }
    toast.success(`${rows.length} Aufgabe(n) angelegt`);
    setSelectedTodos(new Set());
    qc.invalidateQueries({ queryKey: ["tasks"] });
  }

  function resetRecording() {
    setRecState("idle");
    setSuggestion(null);
    setElapsed(0);
    chunksRef.current = [];
  }

  const save = useMutation({
    mutationFn: async () => {
      const opt = RESULTS[callType].find((r) => r.value === result);
      if (!opt) throw new Error("Bitte ein Ergebnis wählen");
      const startedAt = new Date();
      const durationSec = duration ? Number(duration) * 60 : null;
      const endedAt = durationSec ? new Date(startedAt.getTime() + durationSec * 1000).toISOString() : null;

      const { error } = await supabase.from("call_activities").insert({
        organization_id: organizationId,
        case_id: caseId,
        contact_id: contactId ?? null,
        user_id: user?.id ?? null,
        call_type: callType,
        started_at: startedAt.toISOString(),
        ended_at: endedAt,
        duration_seconds: durationSec,
        result_label: opt.label,
        note: note || null,
        next_action_at: nextActionAt ? new Date(nextActionAt).toISOString() : null,
        callback_requested: callbackRequested || (opt.flags.callback_requested ?? false),
        was_reached: opt.flags.was_reached ?? null,
        gatekeeper_reached: opt.flags.gatekeeper_reached ?? null,
        relevant_person_reached: opt.flags.relevant_person_reached ?? null,
        interest_expressed: opt.flags.interest_expressed ?? null,
        appointment_scheduled: opt.flags.appointment_scheduled ?? null,
        wrong_number: opt.flags.wrong_number ?? null,
        not_responsible: opt.flags.not_responsible ?? null,
        no_interest: opt.flags.no_interest ?? null,
        disqualified: opt.flags.disqualified ?? null,
      });
      if (error) throw error;

      const updates: Record<string, any> = { last_contact_attempt_at: startedAt.toISOString() };
      if (opt.flags.was_reached) updates.last_successful_contact_at = startedAt.toISOString();
      if (opt.flags.appointment_scheduled) updates.calendly_event_status = "manual_scheduled";
      if (nextActionAt) updates.next_action_at = new Date(nextActionAt).toISOString();
      await supabase.from("deals").update(updates as any).eq("id", caseId);

      const { data: c } = await supabase.from("deals")
        .select("call_attempt_count, reached_count, appointment_count")
        .eq("id", caseId).single();
      if (c) {
        await supabase.from("deals").update({
          call_attempt_count: (c.call_attempt_count ?? 0) + 1,
          reached_count: (c.reached_count ?? 0) + (opt.flags.was_reached ? 1 : 0),
          appointment_count: (c.appointment_count ?? 0) + (opt.flags.appointment_scheduled ? 1 : 0),
        }).eq("id", caseId);
      }
    },
    onSuccess: () => {
      toast.success("Anruf protokolliert");
      qc.invalidateQueries({ queryKey: ["calls", caseId] });
      qc.invalidateQueries({ queryKey: ["lead", caseId] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["controlling"] });
      setOpen(false);
      setResult(""); setNote(""); setDuration(""); setNextActionAt(""); setCallbackRequested(false);
      resetRecording();
    },
    onError: (e: any) => toast.error(e.message ?? "Fehler beim Speichern"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {(!isControlled || trigger) && (
        <DialogTrigger asChild>
          {trigger ?? <Button size="sm" variant="outline"><Phone className="mr-2 h-4 w-4" />Anruf erfassen</Button>}
        </DialogTrigger>
      )}
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif">Anruf protokollieren</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Anruftyp</Label>
              <Select value={callType} onValueChange={(v) => { setCallType(v as CallType); setResult(""); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="opening">Opening (Erstkontakt)</SelectItem>
                  <SelectItem value="setting">Setting (Terminierung)</SelectItem>
                  <SelectItem value="closing">Closing (Erstberatung)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Dauer (Min.)</Label>
              <Input type="number" min="0" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="z. B. 5" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Ergebnis *</Label>
            <Select value={result} onValueChange={setResult}>
              <SelectTrigger><SelectValue placeholder="Ergebnis wählen" /></SelectTrigger>
              <SelectContent>
                {RESULTS[callType].map((r) => (
                  <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* === Audio-Transkription === */}
          <div className="rounded-md border bg-muted/20 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-medium flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Audio-Transkription
              </div>
              {recState === "recording" && (
                <span className="text-xs font-mono text-destructive flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-destructive animate-pulse" />
                  {formatSec(elapsed)}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Nimm das Gespräch auf — die KI fasst Inhalte, To-dos, Deadlines und nächste Schritte automatisch zusammen.
              Mit Start bestätigst du die Einwilligung des Gesprächspartners.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {recState === "idle" && (
                <Button type="button" size="sm" variant="outline" onClick={startRecording}>
                  <Mic className="h-4 w-4 mr-1.5" /> Aufnahme starten
                </Button>
              )}
              {recState === "recording" && (
                <Button type="button" size="sm" variant="destructive" onClick={stopAndProcess}>
                  <Square className="h-4 w-4 mr-1.5" /> Stoppen & analysieren
                </Button>
              )}
              {recState === "processing" && (
                <span className="text-xs text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Transkribiere & analysiere …
                </span>
              )}
              {(recState === "ready" || recState === "error") && (
                <Button type="button" size="sm" variant="ghost" onClick={resetRecording}>
                  Neu aufnehmen
                </Button>
              )}
            </div>
            {suggestion && recState === "ready" && (
              <div className="mt-2 rounded-md border bg-background p-3 text-xs space-y-2">
                {suggestion.summary && (
                  <div><div className="font-medium mb-0.5">Zusammenfassung</div><p className="text-muted-foreground">{suggestion.summary}</p></div>
                )}
                {!!suggestion.key_points?.length && (
                  <div>
                    <div className="font-medium mb-0.5">Wesentliche Inhalte</div>
                    <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                      {suggestion.key_points.map((k, i) => <li key={i}>{k}</li>)}
                    </ul>
                  </div>
                )}
                {!!suggestion.next_actions?.length && (
                  <div>
                    <div className="font-medium mb-1">To-dos / Deadlines</div>
                    <ul className="space-y-1">
                      {suggestion.next_actions.map((k, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Checkbox checked={selectedTodos.has(i)} onCheckedChange={() => toggleTodo(i)} className="mt-0.5" />
                          <span className="text-muted-foreground">{k}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 mt-1">
                  <Button type="button" size="sm" onClick={applySuggestion}>In Notiz übernehmen</Button>
                  {!!suggestion.next_actions?.length && (
                    <Button type="button" size="sm" variant="secondary" onClick={createSelectedTasks} disabled={selectedTodos.size === 0}>
                      Als Aufgaben anlegen ({selectedTodos.size})
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* === Live-Coach === */}
          <LiveCallIntelligencePanel
            organizationId={organizationId}
            caseId={caseId}
          />

          <div className="space-y-1.5">
            <Label>Notiz</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={5} placeholder="Gesprächsverlauf, Einwände, Vereinbarungen …" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Nächste Aktion</Label>
              <Input type="datetime-local" value={nextActionAt} onChange={(e) => setNextActionAt(e.target.value)} />
            </div>
            <label className="flex items-end gap-2 pb-2">
              <Checkbox checked={callbackRequested} onCheckedChange={(v) => setCallbackRequested(!!v)} />
              <span className="text-sm">Rückruf gewünscht</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Abbrechen</Button>
          <Button onClick={() => save.mutate()} disabled={!result || save.isPending}>
            {save.isPending ? "Speichern …" : "Speichern"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
