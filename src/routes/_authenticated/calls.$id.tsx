import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  getCallRecording,
  getCallTranscript,
  triggerTranscription,
  triggerSummarization,
  getCallCoaching,
  triggerCoaching,
  updateSelfAssessment,
  updateManagerNotes,
} from "@/lib/calls.functions";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/calls/$id")({
  component: CallDetail,
  head: () => ({ meta: [{ title: "Call Detail" }] }),
  errorComponent: CallDetailError,
  notFoundComponent: () => (
    <div className="p-6 text-sm text-muted-foreground">Call nicht gefunden.</div>
  ),
});

function CallDetailError({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  // Sichtbare, klickbare Fehler-UI statt weißer Seite. Der Stacktrace landet
  // gleichzeitig über installGlobalErrorHandlers im Bug-Menü.
  return (
    <div className="p-6 max-w-2xl mx-auto">
      <Card className="p-5 border-destructive/40 bg-destructive/5 space-y-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="font-medium">Call konnte nicht geladen werden</h2>
            <p className="text-xs text-muted-foreground mt-1 break-words">
              {error?.message || "Unbekannter Fehler beim Rendern der Call-Detailseite."}
            </p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" onClick={() => { router.invalidate(); reset(); }}>Erneut versuchen</Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/calls">Zurück zur Liste</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}

function fmtMs(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function CallDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const fetchOne = useServerFn(getCallRecording);
  const fetchTr = useServerFn(getCallTranscript);
  const fetchCoach = useServerFn(getCallCoaching);
  const doTranscribe = useServerFn(triggerTranscription);
  const doSummarize = useServerFn(triggerSummarization);
  const doCoach = useServerFn(triggerCoaching);
  const saveSelf = useServerFn(updateSelfAssessment);
  const saveMgr = useServerFn(updateManagerNotes);

  const recQ = useQuery({
    queryKey: ["call-recording", id],
    queryFn: () => fetchOne({ data: { id } }),
  });
  const trQ = useQuery({
    queryKey: ["call-transcript", id],
    queryFn: () => fetchTr({ data: { recordingId: id } }),
  });
  const coachQ = useQuery({
    queryKey: ["call-coaching", id],
    queryFn: () => fetchCoach({ data: { recordingId: id } }),
  });

  const transcribeM = useMutation({
    mutationFn: () => doTranscribe({ data: { recordingId: id } }),
    onSuccess: () => { toast.success("Transkription abgeschlossen"); qc.invalidateQueries({ queryKey: ["call-recording", id] }); qc.invalidateQueries({ queryKey: ["call-transcript", id] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });
  const summarizeM = useMutation({
    mutationFn: () => doSummarize({ data: { recordingId: id } }),
    onSuccess: () => { toast.success("Analyse erstellt"); qc.invalidateQueries({ queryKey: ["call-transcript", id] }); qc.invalidateQueries({ queryKey: ["call-recording", id] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });
  const coachM = useMutation({
    mutationFn: () => doCoach({ data: { recordingId: id } }),
    onSuccess: () => { toast.success("Coaching-Analyse erstellt"); qc.invalidateQueries({ queryKey: ["call-coaching", id] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });
  const selfM = useMutation({
    mutationFn: (text: string) => saveSelf({ data: { recordingId: id, text } }),
    onSuccess: () => { toast.success("Selbsteinschätzung gespeichert"); qc.invalidateQueries({ queryKey: ["call-coaching", id] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });
  const mgrM = useMutation({
    mutationFn: (text: string) => saveMgr({ data: { recordingId: id, text } }),
    onSuccess: () => { toast.success("Manager-Notiz gespeichert"); qc.invalidateQueries({ queryKey: ["call-coaching", id] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  const [activeIdx, setActiveIdx] = useState<number>(-1);
  const [selfText, setSelfText] = useState<string>("");
  const [mgrText, setMgrText] = useState<string>("");

  if (recQ.isLoading) return <div className="p-6 text-sm text-muted-foreground">Lade…</div>;
  if (recQ.error || !recQ.data) return <div className="p-6 text-sm text-destructive">Kein Zugriff oder nicht gefunden.</div>;

  const r = recQ.data.recording;
  const tr = trQ.data?.transcript;
  const an = trQ.data?.analysis;
  const segs: any[] = tr?.segments ?? [];

  const seek = (ms: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = ms / 1000;
      audioRef.current.play().catch(() => {});
    }
  };

  const onTimeUpdate = () => {
    const ms = (audioRef.current?.currentTime ?? 0) * 1000;
    const i = segs.findIndex((s) => ms >= s.start_ms && ms <= s.end_ms);
    if (i !== activeIdx) setActiveIdx(i);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Call vom {new Date(r.started_at).toLocaleString("de-DE")}</h1>
        <div className="text-xs text-muted-foreground mt-1 flex gap-2 items-center flex-wrap">
          <Badge variant="outline">{r.status}</Badge>
          <span>Dauer: {r.duration_seconds ?? "—"}s</span>
          <span>·</span>
          <span>Audio bis {new Date(r.audio_expires_at).toLocaleDateString("de-DE")}</span>
          <span>·</span>
          <span>Transkript bis {new Date(r.transcript_expires_at).toLocaleDateString("de-DE")}</span>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="font-medium">Aufnahme</h2>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!r.storage_path || transcribeM.isPending}
              onClick={() => transcribeM.mutate()}>
              {transcribeM.isPending ? "Transkribiere…" : tr ? "Neu transkribieren" : "Transkribieren"}
            </Button>
            <Button size="sm" disabled={!tr || summarizeM.isPending}
              onClick={() => summarizeM.mutate()}>
              {summarizeM.isPending ? "Analysiere…" : an ? "Neu analysieren" : "Analyse erstellen"}
            </Button>
          </div>
        </div>
        {recQ.data.signedUrl ? (
          <audio ref={audioRef} controls src={recQ.data.signedUrl} className="w-full" onTimeUpdate={onTimeUpdate} />
        ) : (
          <p className="text-sm text-muted-foreground">Keine Audiodatei (ggf. abgelaufen).</p>
        )}
      </Card>

      {tr?.speaker_stats && (
        <Card className="p-4">
          <h2 className="font-medium mb-3">Sprech-Metriken</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            <Stat label="Agent spricht" value={`${tr.speaker_stats.agent_talk_s}s`} />
            <Stat label="Kunde spricht" value={`${tr.speaker_stats.customer_talk_s}s`} />
            <Stat label="Talk/Listen" value={`${Math.round(tr.speaker_stats.talk_ratio * 100)}% / ${Math.round(tr.speaker_stats.listen_ratio * 100)}%`} />
            <Stat label="Längster Monolog" value={`${tr.speaker_stats.longest_monologue_s}s`} />
          </div>
        </Card>
      )}

      {an && (
        <Card className="p-4 space-y-3">
          <h2 className="font-medium">Zusammenfassung</h2>
          <p className="text-sm">{an.summary}</p>
          {an.tags?.length > 0 && (
            <div className="flex gap-1 flex-wrap">
              {an.tags.map((t: string) => <Badge key={t} variant="secondary">{t}</Badge>)}
            </div>
          )}
          {an.key_points?.length > 0 && (
            <div>
              <h3 className="text-xs font-medium uppercase text-muted-foreground mb-1">Kernpunkte</h3>
              <ul className="list-disc pl-5 text-sm space-y-1">{an.key_points.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>
            </div>
          )}
          {an.next_actions?.length > 0 && (
            <div>
              <h3 className="text-xs font-medium uppercase text-muted-foreground mb-1">Nächste Schritte</h3>
              <ul className="list-disc pl-5 text-sm space-y-1">{an.next_actions.map((p: string, i: number) => <li key={i}>{p}</li>)}</ul>
            </div>
          )}
          {an.crm_suggestions && Object.keys(an.crm_suggestions).length > 0 && (
            <div className="text-xs text-muted-foreground">
              CRM-Vorschlag: {JSON.stringify(an.crm_suggestions)}
            </div>
          )}
        </Card>
      )}

      <Card className="p-4 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="font-medium">Coaching & Qualität</h2>
          <Button size="sm" disabled={!tr || coachM.isPending} onClick={() => coachM.mutate()}>
            {coachM.isPending ? "Analysiere…" : coachQ.data?.coaching ? "Neu coachen" : "Coaching starten"}
          </Button>
        </div>
        {!coachQ.data?.coaching && <p className="text-sm text-muted-foreground">Noch keine Coaching-Analyse. Benötigt ein Transkript.</p>}
        {coachQ.data?.coaching && (
          <CoachingDetail
            c={coachQ.data.coaching}
            selfText={selfText}
            setSelfText={setSelfText}
            mgrText={mgrText}
            setMgrText={setMgrText}
            selfPending={selfM.isPending}
            mgrPending={mgrM.isPending}
            onSaveSelf={() => selfM.mutate(selfText)}
            onSaveMgr={() => mgrM.mutate(mgrText)}
          />
        )}
      </Card>

      <Card className="p-4">
        <h2 className="font-medium mb-3">Transkript</h2>
        {!tr && <p className="text-sm text-muted-foreground">Noch kein Transkript. Klicke „Transkribieren" oben.</p>}
        {tr && segs.length === 0 && <p className="text-sm text-muted-foreground">{tr.full_text}</p>}
        {segs.length > 0 && (
          <div className="space-y-1 max-h-[60vh] overflow-y-auto">
            {segs.map((s, i) => (
              <button
                key={i}
                onClick={() => seek(s.start_ms)}
                className={`w-full text-left flex gap-3 px-2 py-1.5 rounded hover:bg-muted/50 ${i === activeIdx ? "bg-muted" : ""}`}
              >
                <span className="text-xs text-muted-foreground tabular-nums w-12 shrink-0">{fmtMs(s.start_ms)}</span>
                <span className={`text-xs font-medium w-16 shrink-0 ${s.speaker === "agent" ? "text-primary" : "text-foreground"}`}>{s.speaker}</span>
                <span className="text-sm">{s.text}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{v}</span>
      </div>
      <Progress value={v} />
    </div>
  );
}

function CoachingDetail({
  c,
  selfText, setSelfText, mgrText, setMgrText,
  selfPending, mgrPending, onSaveSelf, onSaveMgr,
}: {
  c: any;
  selfText: string;
  setSelfText: (v: string) => void;
  mgrText: string;
  setMgrText: (v: string) => void;
  selfPending: boolean;
  mgrPending: boolean;
  onSaveSelf: () => void;
  onSaveMgr: () => void;
}) {
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <ScoreBar label="Gesamt" value={c.overall_score ?? 0} />
        <ScoreBar label="Discovery" value={c.discovery_score ?? 0} />
        <ScoreBar label="Einwände" value={c.objection_handling_score ?? 0} />
        <ScoreBar label="Closing" value={c.closing_score ?? 0} />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {c.strengths?.length > 0 && (
          <div>
            <h3 className="text-xs font-medium uppercase text-muted-foreground mb-1">Stärken</h3>
            <ul className="list-disc pl-5 text-sm space-y-1">{c.strengths.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
          </div>
        )}
        {c.weaknesses?.length > 0 && (
          <div>
            <h3 className="text-xs font-medium uppercase text-muted-foreground mb-1">Schwächen</h3>
            <ul className="list-disc pl-5 text-sm space-y-1">{c.weaknesses.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
          </div>
        )}
      </div>
      {Array.isArray(c.coaching_tips) && c.coaching_tips.length > 0 && (
        <div>
          <h3 className="text-xs font-medium uppercase text-muted-foreground mb-1">Coaching-Tipps</h3>
          <ul className="space-y-2">
            {c.coaching_tips.map((t: any, i: number) => (
              <li key={i} className="text-sm border-l-2 border-primary/40 pl-3">
                <span className="text-xs uppercase text-muted-foreground mr-2">{t.area}</span>
                {t.tip}
                {t.example && <div className="text-xs text-muted-foreground italic mt-1">„{t.example}"</div>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {Array.isArray(c.objections) && c.objections.length > 0 && (
        <div>
          <h3 className="text-xs font-medium uppercase text-muted-foreground mb-1">Einwände</h3>
          <ul className="space-y-2">
            {c.objections.map((o: any, i: number) => (
              <li key={i} className="text-sm rounded border p-2">
                <div className="flex items-center gap-2 mb-1">
                  <Badge variant={o.handled_well ? "secondary" : "destructive"}>{o.type}</Badge>
                  <span className="text-xs text-muted-foreground">{o.handled_well ? "gut behandelt" : "verbesserungsfähig"}</span>
                </div>
                <div className="italic">„{o.quote}"</div>
                {o.agent_response && <div className="text-xs mt-1"><b>Agent:</b> {o.agent_response}</div>}
                {!o.handled_well && o.better_response && (
                  <div className="text-xs mt-1 text-primary"><b>Besser:</b> {o.better_response}</div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-4 pt-2 border-t">
        <div className="space-y-2">
          <h3 className="text-xs font-medium uppercase text-muted-foreground">Selbsteinschätzung</h3>
          <Textarea rows={3} placeholder="Wie lief das Gespräch aus deiner Sicht?"
            value={selfText} onChange={(e) => setSelfText(e.target.value)} />
          {c.self_assessment && !selfText && (
            <p className="text-xs text-muted-foreground whitespace-pre-wrap">{c.self_assessment}</p>
          )}
          <Button size="sm" variant="outline" disabled={!selfText || selfPending} onClick={onSaveSelf}>
            Speichern
          </Button>
        </div>
        <div className="space-y-2">
          <h3 className="text-xs font-medium uppercase text-muted-foreground">Manager-Notizen</h3>
          <Textarea rows={3} placeholder="Coaching-Hinweise (nur Teamleitung/Admin)"
            value={mgrText} onChange={(e) => setMgrText(e.target.value)} />
          {c.manager_notes && !mgrText && (
            <p className="text-xs text-muted-foreground whitespace-pre-wrap">{c.manager_notes}</p>
          )}
          <Button size="sm" variant="outline" disabled={!mgrText || mgrPending} onClick={onSaveMgr}>
            Speichern
          </Button>
        </div>
      </div>
      <div className="text-xs text-muted-foreground">Modell: {c.model_used ?? "—"}</div>
    </>
  );
}

