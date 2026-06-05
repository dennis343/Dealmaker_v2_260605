import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Phone, AlertTriangle, TrendingUp, Lightbulb, Clock, MessageSquare, Sparkles, HelpCircle, PauseCircle, Check, ExternalLink, Dumbbell } from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { formatDateTimeCET } from "@/lib/format-date";
import { computeVoiceMetricsFromSnippets } from "@/lib/voice-metrics";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { seedObjectionFromCall } from "@/lib/sparring.functions";
import { useModuleEnabled } from "@/hooks/useModuleEnabled";

type Props = { dealId: string; organizationId: string };

type SnapRow = {
  id: string;
  session_key: string;
  created_at: string;
  ts_seconds: number;
  conversation_quality_score: number | null;
  closing_probability: number | null;
  appointment_probability: number | null;
  resistance_level: number | null;
  stress_indicator_level: number | null;
  positive_signal_level: number | null;
  recommended_action: string | null;
  suggested_phrase: string | null;
  detected_objection: string | null;
  detected_buying_signal: string | null;
  current_risk: string | null;
  transcript_delta: string | null;
  explanation: string | null;
};

type SessionGroup = {
  sessionKey: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  snapshots: SnapRow[];
  note?: any;
  callSession?: { id: string; uncertainty_events: any[]; stall_events: any[] } | null;
  autoTasks: AutoTaskRow[];
};

type AutoTaskRow = {
  id: string;
  title: string;
  description: string | null;
  ai_reason: string | null;
  priority: string;
  status: string;
  due_at: string | null;
  call_session_id: string | null;
};

export function LeadCallReport({ dealId, organizationId }: Props) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["lead-call-intelligence", dealId],
    queryFn: async () => {
      const [snapsRes, notesRes, sessionsRes, tasksRes] = await Promise.all([
        supabase
          .from("live_call_intelligence_snapshots")
          .select("*")
          .eq("organization_id", organizationId)
          .eq("case_id", dealId)
          .order("created_at", { ascending: true })
          .limit(1000),
        supabase
          .from("notes")
          .select("id, note_text, metadata, created_at, user_id")
          .eq("organization_id", organizationId)
          .eq("case_id", dealId)
          .filter("metadata->>kind", "eq", "call_summary")
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("call_sessions")
          .select("id, twilio_call_sid, uncertainty_events, stall_events")
          .eq("organization_id", organizationId)
          .eq("deal_id", dealId)
          .limit(200),
        supabase
          .from("tasks")
          .select("id, title, description, ai_reason, priority, status, due_at, call_session_id")
          .eq("organization_id", organizationId)
          .eq("case_id", dealId)
          .eq("auto_generated", true)
          .limit(200),
      ]);
      if (snapsRes.error) throw snapsRes.error;
      if (notesRes.error) throw notesRes.error;

      const snaps = (snapsRes.data ?? []) as SnapRow[];
      const notes = (notesRes.data ?? []) as any[];
      const sessions = (sessionsRes.data ?? []) as any[];
      const tasks = (tasksRes.data ?? []) as AutoTaskRow[];

      const bySession = new Map<string, SnapRow[]>();
      for (const s of snaps) {
        const arr = bySession.get(s.session_key) ?? [];
        arr.push(s);
        bySession.set(s.session_key, arr);
      }

      const groups: SessionGroup[] = Array.from(bySession.entries()).map(([key, rows]) => {
        const startedAt = rows[0].created_at;
        const endedAt = rows[rows.length - 1].created_at;
        const durationSec = Math.max(
          rows[rows.length - 1].ts_seconds ?? 0,
          Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000),
        );
        let note = notes.find((n) => n.metadata?.session_key === key);
        if (!note) {
          const endTs = new Date(endedAt).getTime();
          note = notes.find((n) => Math.abs(new Date(n.created_at).getTime() - endTs) < 90_000);
        }
        const cs = sessions.find((s) => s.twilio_call_sid === key) ?? null;
        const callSession = cs ? {
          id: cs.id as string,
          uncertainty_events: Array.isArray(cs.uncertainty_events) ? cs.uncertainty_events : [],
          stall_events: Array.isArray(cs.stall_events) ? cs.stall_events : [],
        } : null;
        const autoTasks = cs ? tasks.filter((t) => t.call_session_id === cs.id) : [];
        return { sessionKey: key, startedAt, endedAt, durationSec, snapshots: rows, note, callSession, autoTasks };
      });

      groups.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
      return groups;
    },
  });

  const completeTask = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase
        .from("tasks")
        .update({ status: "done", completed_at: new Date().toISOString() })
        .eq("id", taskId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Aufgabe erledigt");
      qc.invalidateQueries({ queryKey: ["lead-call-intelligence", dealId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  if (isLoading) {
    return (
      <Card className="p-4 sm:p-5 lg:col-span-2">
        <p className="text-sm text-muted-foreground">Lädt Call-Reports …</p>
      </Card>
    );
  }

  const groups = data ?? [];
  if (groups.length === 0) {
    return (
      <Card className="p-4 sm:p-5 lg:col-span-2">
        <h2 className="font-serif text-lg mb-2 flex items-center gap-2">
          <Phone className="h-4 w-4" /> Call-Coach
        </h2>
        <p className="text-sm text-muted-foreground">
          Noch keine analysierten Gespräche zu diesem Lead. Sobald ein Anruf mit aktivierter Live-Auswertung
          beendet wird, erscheint hier automatisch die KI-Zusammenfassung.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-5 lg:col-span-2 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-serif text-lg flex items-center gap-2">
          <Phone className="h-4 w-4" /> Call-Coach
        </h2>
        <span className="text-xs text-muted-foreground">{groups.length} {groups.length === 1 ? "Gespräch" : "Gespräche"}</span>
      </div>

      <Tabs defaultValue={groups[0].sessionKey}>
        <TabsList className="flex-wrap h-auto">
          {groups.slice(0, 8).map((g) => (
            <TabsTrigger key={g.sessionKey} value={g.sessionKey} className="text-xs">
              {new Date(g.startedAt).toLocaleDateString("de-DE", {
                day: "2-digit",
                month: "2-digit",
                timeZone: "Europe/Berlin",
              })}{" "}
              · {Math.max(1, Math.round(g.durationSec / 60))} Min
            </TabsTrigger>
          ))}
        </TabsList>
        {groups.map((g) => (
          <SessionPanel key={g.sessionKey} group={g} onCompleteTask={(id) => completeTask.mutate(id)} />
        ))}
      </Tabs>
    </Card>
  );
}

function SessionPanel({ group, onCompleteTask }: { group: SessionGroup; onCompleteTask: (id: string) => void }) {
  const summary = group.note?.metadata?.summary ?? null;
  const kpis = group.note?.metadata?.kpi_averages ?? null;
  const objections: string[] = summary?.objections ?? [];
  const signals: string[] = summary?.buying_signals ?? [];
  const tasks: any[] = summary?.follow_up_tasks ?? [];
  const cues: string[] = summary?.closing_resistance?.cues ?? [];
  const emotions: string[] = summary?.emotion_indicators ?? [];

  const liveHints = group.snapshots
    .filter((s) => s.recommended_action || s.detected_objection || s.detected_buying_signal)
    .slice(-12);

  const transcriptParts = group.snapshots
    .map((s) => s.transcript_delta)
    .filter((t) => typeof t === "string" && t!.trim().length > 0) as string[];

  return (
    <TabsContent value={group.sessionKey} className="space-y-3 pt-3">
      <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
        <Clock className="h-3 w-3" />
        <span>{formatDateTimeCET(group.startedAt)}</span>
        <span>·</span>
        <span>{Math.max(1, Math.round(group.durationSec / 60))} Min.</span>
        <span>·</span>
        <span>{group.snapshots.length} Snapshots</span>
        {summary?.sentiment && (
          <Badge variant="outline" className="text-[10px]">Sentiment: {summary.sentiment}</Badge>
        )}
        {!group.note && (
          <Badge variant="outline" className="text-[10px]">Live-Daten · keine KI-Zusammenfassung</Badge>
        )}
      </div>

      {summary?.synopsis && (
        <div className="rounded-md border bg-muted/30 p-3">
          <p className="text-sm whitespace-pre-wrap">{summary.synopsis}</p>
          {summary.next_best_action && (
            <p className="text-sm mt-2 font-medium">→ {summary.next_best_action}</p>
          )}
        </div>
      )}

      {kpis && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            ["Closing-Wahrsch.", kpis.closing_probability, "%"],
            ["Termin-Wahrsch.", kpis.appointment_probability, "%"],
            ["Widerstand", kpis.resistance_level, ""],
            ["Stress-Indikator", kpis.stress_indicator_level, ""],
          ].map(([label, val, unit]) =>
            val == null ? null : (
              <div key={label as string} className="rounded-md border p-2">
                <div className="text-muted-foreground">{label}</div>
                <div className="font-mono text-sm">{val}{unit}</div>
              </div>
            ),
          )}
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-3">
        {(objections.length > 0 || cues.length > 0) && (
          <Card className="p-3 border-l-4 border-destructive">
            <h3 className="text-sm font-medium flex items-center gap-2 mb-2">
              <AlertTriangle className="h-4 w-4 text-destructive" /> Einwände & Widerstand
            </h3>
            <ul className="text-sm space-y-1.5">
              {objections.map((o, i) => (
                <li key={`o${i}`} className="flex items-start gap-2">
                  <span className="text-muted-foreground">•</span>
                  <span className="flex-1">{o}</span>
                  <DrillItButton text={o} />
                </li>
              ))}
              {cues.map((c, i) => <li key={`c${i}`} className="text-muted-foreground pl-3.5">• {c}</li>)}
            </ul>
          </Card>
        )}

        {signals.length > 0 && (
          <Card className="p-3 border-l-4 border-emerald-600">
            <h3 className="text-sm font-medium flex items-center gap-2 mb-2">
              <TrendingUp className="h-4 w-4 text-emerald-600" /> Kaufsignale
            </h3>
            <ul className="text-sm space-y-1 list-disc pl-5">
              {signals.map((s, i) => <li key={i}>{s}</li>)}
            </ul>
          </Card>
        )}

        {emotions.length > 0 && (
          <Card className="p-3 border-l-4 border-amber-500 md:col-span-2">
            <h3 className="text-sm font-medium flex items-center gap-2 mb-2">
              <Lightbulb className="h-4 w-4 text-amber-600" /> Wirkungs-/Emotionsindikatoren
            </h3>
            <ul className="text-sm space-y-1 list-disc pl-5 text-muted-foreground">
              {emotions.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
            <p className="text-[10px] text-muted-foreground mt-2 italic">
              Wirkungseinschätzung, keine objektive Emotionserkennung / Diagnose.
            </p>
          </Card>
        )}

        {tasks.length > 0 && (
          <Card className="p-3 border-l-4 border-primary md:col-span-2">
            <h3 className="text-sm font-medium mb-2">Vorgeschlagene Folgeaufgaben</h3>
            <ul className="text-sm space-y-1">
              {tasks.map((t: any, i: number) => (
                <li key={i} className="flex items-start gap-2">
                  <span>☐</span>
                  <span>
                    <span className="font-medium">{t.title}</span>
                    {t.due_in_days != null && (
                      <span className="text-muted-foreground"> · in {t.due_in_days} Tagen</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {liveHints.length > 0 && (
        <details className="rounded-md border">
          <summary className="cursor-pointer text-xs text-muted-foreground p-3 hover:bg-muted/50">
            Live-Empfehlungen während des Gesprächs ({liveHints.length})
          </summary>
          <ul className="divide-y">
            {liveHints.map((s) => (
              <li key={s.id} className="p-2 text-xs">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="font-mono">{fmtTs(s.ts_seconds)}</span>
                  {s.detected_objection && (
                    <Badge variant="destructive" className="text-[10px]">Einwand</Badge>
                  )}
                  {s.detected_buying_signal && (
                    <Badge className="text-[10px] bg-emerald-600">Signal</Badge>
                  )}
                </div>
                {s.recommended_action && <p className="mt-1">💡 {s.recommended_action}</p>}
                {s.suggested_phrase && (
                  <p className="mt-1 italic text-muted-foreground">„{s.suggested_phrase}"</p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {group.autoTasks.length > 0 && (
        <Card className="p-3 border-l-4 border-emerald-600">
          <h3 className="text-sm font-medium flex items-center gap-2 mb-2">
            <Sparkles className="h-4 w-4 text-emerald-600" /> Automatisch generierte Aufgaben
          </h3>
          <ul className="space-y-2 text-sm">
            {group.autoTasks.map((t) => (
              <li key={t.id} className="rounded-md border p-2">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium flex items-center gap-2 flex-wrap">
                      <span>{t.title}</span>
                      <Badge variant="outline" className="text-[10px]">{t.priority}</Badge>
                      {t.status === "done" && <Badge className="text-[10px] bg-emerald-600">erledigt</Badge>}
                      {t.due_at && <span className="text-xs text-muted-foreground">fällig {new Date(t.due_at).toLocaleDateString("de-DE")}</span>}
                    </div>
                    {t.description && <p className="text-xs text-muted-foreground mt-1">{t.description}</p>}
                    {t.ai_reason && <p className="text-[11px] italic text-muted-foreground mt-1">KI: {t.ai_reason}</p>}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button asChild variant="ghost" size="sm">
                      <Link to="/tasks" search={{ highlight: t.id } as any}><ExternalLink className="h-3 w-3" /></Link>
                    </Button>
                    {t.status !== "done" && (
                      <Button variant="ghost" size="sm" onClick={() => onCompleteTask(t.id)}>
                        <Check className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(group.callSession?.uncertainty_events.length || group.callSession?.stall_events.length) ? (
        <Card className="p-3 border-l-4 border-slate-400">
          <h3 className="text-sm font-medium flex items-center gap-2 mb-2">
            <HelpCircle className="h-4 w-4 text-slate-500" /> Verlauf Unsicherheiten & Staus
          </h3>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            {group.callSession.uncertainty_events.length > 0 && (
              <div>
                <div className="font-medium mb-1 text-amber-700">Unsicherheiten ({group.callSession.uncertainty_events.length})</div>
                <ul className="space-y-1 list-disc pl-4 text-muted-foreground">
                  {group.callSession.uncertainty_events.slice(-8).map((e: any, i: number) => (
                    <li key={i}>{e?.phrase ?? JSON.stringify(e)}</li>
                  ))}
                </ul>
              </div>
            )}
            {group.callSession.stall_events.length > 0 && (
              <div>
                <div className="font-medium mb-1 text-slate-600 flex items-center gap-1"><PauseCircle className="h-3 w-3" />Staus ({group.callSession.stall_events.length})</div>
                <ul className="space-y-1 list-disc pl-4 text-muted-foreground">
                  {group.callSession.stall_events.slice(-8).map((e: any, i: number) => (
                    <li key={i}>{e?.duration_sec ? `${e.duration_sec}s` : ""} {e?.context ?? ""}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      ) : null}

      {transcriptParts.length > 0 && (() => {
        const vm = computeVoiceMetricsFromSnippets(transcriptParts, group.durationSec);
        const wpmFlag = vm.avgWpm > 0 && (vm.avgWpm < 110 || vm.avgWpm > 170);
        const fillerFlag = vm.fillerDensityPerMin > 4;
        const monologueFlag = vm.longestMonologueSeconds > 30;
        return (
          <Card className="p-3">
            <div className="text-xs font-medium mb-2 flex items-center gap-1">
              <MessageSquare className="h-3 w-3" /> Sprach-Metriken
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-md border p-2">
                <div className="text-muted-foreground">Sprechtempo</div>
                <div className={`font-mono text-sm ${wpmFlag ? "text-amber-600" : ""}`}>{vm.avgWpm} WPM</div>
              </div>
              <div className="rounded-md border p-2">
                <div className="text-muted-foreground">Füllwörter</div>
                <div className={`font-mono text-sm ${fillerFlag ? "text-amber-600" : ""}`}>{vm.fillerCount} <span className="text-muted-foreground">({vm.fillerDensityPerMin}/min)</span></div>
              </div>
              <div className="rounded-md border p-2">
                <div className="text-muted-foreground">Längster Monolog</div>
                <div className={`font-mono text-sm ${monologueFlag ? "text-amber-600" : ""}`}>≈ {vm.longestMonologueSeconds}s</div>
              </div>
              <div className="rounded-md border p-2">
                <div className="text-muted-foreground">Wortzahl</div>
                <div className="font-mono text-sm">{vm.userWords}</div>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground mt-2">
              Heuristik auf Basis Gesamttranskript ohne Speaker-Trennung. Richtwerte: 110–170 WPM, &lt; 4 Füllwörter/Min., Monologe unter 30 s.
            </p>
          </Card>
        );
      })()}

      {transcriptParts.length > 0 && (
        <details className="rounded-md border">
          <summary className="cursor-pointer text-xs text-muted-foreground p-3 hover:bg-muted/50 flex items-center gap-2">
            <MessageSquare className="h-3 w-3" /> Transkript ({transcriptParts.length} Segmente)
          </summary>
          <div className="p-3 max-h-80 overflow-y-auto text-xs whitespace-pre-wrap text-foreground/80">
            {transcriptParts.join("\n")}
          </div>
        </details>
      )}
    </TabsContent>
  );
}

function DrillItButton({ text }: { text: string }) {
  const navigate = useNavigate();
  const { enabled } = useModuleEnabled("sparring");
  const seed = useServerFn(seedObjectionFromCall);
  const m = useMutation({
    mutationFn: () => seed({ data: { text } }),
    onSuccess: (r) => {
      toast.success(r.reused ? "Einwand bereits in Bibliothek — starte Drill" : "Einwand in Bibliothek übernommen");
      navigate({ to: "/sparring/drill", search: { seed: r.objectionId } });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!enabled) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-6 px-2 text-[11px] shrink-0"
      onClick={() => m.mutate()}
      disabled={m.isPending}
      title="In Einwand-Drill üben"
    >
      <Dumbbell className="h-3 w-3 mr-1" />
      {m.isPending ? "…" : "Üben"}
    </Button>
  );
}

function fmtTs(s: number) {
  const m = Math.floor((s ?? 0) / 60);
  const r = (s ?? 0) % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
