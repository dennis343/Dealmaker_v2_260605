import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Phone, StickyNote, Calendar, Plus, TrendingUp, Zap, ChevronDown, ChevronRight } from "lucide-react";
import { formatDateTimeCET, formatDateCET, formatTimeCET, dayKeyCET } from "@/lib/format-date";

type Kind = "call" | "note" | "calendly" | "score" | "created" | "automation";

type TimelineItem = {
  id: string; kind: Kind;
  at: string; title: string; subtitle?: string; meta?: string;
  // Für Score-Gruppierung:
  scorePoints?: number;
  scoreReason?: string;
};

type TimelineRow =
  | { type: "single"; item: TimelineItem }
  | { type: "score-group"; id: string; at: string; total: number; items: TimelineItem[] };

const ICON: Record<Kind, React.ReactNode> = {
  call: <Phone className="h-3.5 w-3.5" />,
  note: <StickyNote className="h-3.5 w-3.5" />,
  calendly: <Calendar className="h-3.5 w-3.5" />,
  score: <TrendingUp className="h-3.5 w-3.5" />,
  created: <Plus className="h-3.5 w-3.5" />,
  automation: <Zap className="h-3.5 w-3.5" />,
};
const COLOR: Record<Kind, string> = {
  call: "bg-blue-100 text-blue-700",
  note: "bg-amber-100 text-amber-700",
  calendly: "bg-emerald-100 text-emerald-700",
  score: "bg-violet-100 text-violet-700",
  created: "bg-muted text-muted-foreground",
  automation: "bg-cyan-100 text-cyan-700",
};

const INITIAL_VISIBLE = 10;

export function ActivityTimeline({ caseId, createdAt }: { caseId: string; createdAt: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["timeline", caseId],
    queryFn: async () => {
      const [callsRes, notesRes, calRes, scoreRes, autoRes] = await Promise.all([
        supabase.from("call_activities")
          .select("id, started_at, call_type, result_label, was_reached, appointment_scheduled, callback_requested, note, profiles:user_id(full_name, email)")
          .eq("case_id", caseId).order("started_at", { ascending: false }).limit(100),
        supabase.from("notes")
          .select("id, created_at, note_text, visibility, profiles:user_id(full_name, email)")
          .eq("case_id", caseId).is("deleted_at", null).order("created_at", { ascending: false }).limit(100),
        supabase.from("calendly_events")
          .select("id, start_time, end_time, event_name, status, invitee_name, created_at")
          .eq("case_id", caseId).order("created_at", { ascending: false }).limit(50),
        supabase.from("score_events")
          .select("id, created_at, points_delta, reason")
          .eq("case_id", caseId).order("created_at", { ascending: false }).limit(100),
        supabase.from("automation_timeline_events")
          .select("id, created_at, event_type, title, description, severity")
          .eq("deal_id", caseId).order("created_at", { ascending: false }).limit(100),
      ]);

      const items: TimelineItem[] = [];
      for (const c of callsRes.data ?? []) {
        const who = (c as any).profiles?.full_name ?? (c as any).profiles?.email ?? "—";
        const tags = [c.result_label, c.appointment_scheduled && "Termin", c.callback_requested && "Rückruf"]
          .filter(Boolean).join(" · ");
        items.push({
          id: `call-${c.id}`, kind: "call", at: c.started_at!,
          title: `${c.call_type} · ${c.was_reached ? "erreicht" : "nicht erreicht"}`,
          subtitle: c.note ?? undefined,
          meta: `${who}${tags ? " · " + tags : ""}`,
        });
      }
      for (const n of notesRes.data ?? []) {
        const who = (n as any).profiles?.full_name ?? (n as any).profiles?.email ?? "—";
        items.push({
          id: `note-${n.id}`, kind: "note", at: n.created_at!,
          title: "Notiz" + (n.visibility !== "normal" ? ` (${n.visibility})` : ""),
          subtitle: n.note_text, meta: who,
        });
      }
      for (const e of calRes.data ?? []) {
        items.push({
          id: `cal-${e.id}`, kind: "calendly", at: e.created_at!,
          title: `Termin: ${e.event_name ?? "Calendly"}`,
          subtitle: e.start_time ? formatDateTimeCET(e.start_time) : undefined,
          meta: `${e.invitee_name ?? ""} · ${e.status ?? ""}`.trim(),
        });
      }
      for (const s of scoreRes.data ?? []) {
        items.push({
          id: `score-${s.id}`, kind: "score", at: s.created_at!,
          title: `${s.points_delta > 0 ? "+" : ""}${s.points_delta} Score`,
          subtitle: s.reason ?? undefined,
          scorePoints: s.points_delta,
          scoreReason: s.reason ?? undefined,
        });
      }
      for (const a of (autoRes.data ?? []) as any[]) {
        items.push({
          id: `auto-${a.id}`, kind: "automation", at: a.created_at,
          title: a.title, subtitle: a.description ?? undefined,
          meta: a.severity ?? a.event_type,
        });
      }
      items.push({ id: "_created", kind: "created", at: createdAt, title: "Lead erstellt" });

      return items.sort((a, b) => +new Date(b.at) - +new Date(a.at));
    },
  });

  const rows = useMemo<TimelineRow[]>(() => {
    if (!data?.length) return [];
    const out: TimelineRow[] = [];
    let i = 0;
    while (i < data.length) {
      const it = data[i];
      if (it.kind === "score") {
        // Score-Events am gleichen Kalendertag (Europe/Berlin) zusammenfassen.
        const dKey = dayKeyCET(it.at);
        const group: TimelineItem[] = [];
        let j = i;
        while (j < data.length && data[j].kind === "score" && dayKeyCET(data[j].at) === dKey) {
          group.push(data[j]); j++;
        }
        if (group.length > 1) {
          const total = group.reduce((s, g) => s + (g.scorePoints ?? 0), 0);
          out.push({ type: "score-group", id: `sg-${dKey}`, at: group[0].at, total, items: group });
          i = j; continue;
        }
      }
      out.push({ type: "single", item: it });
      i++;
    }
    return out;
  }, [data]);

  const [expanded, setExpanded] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const visible = expanded ? rows : rows.slice(0, INITIAL_VISIBLE);
  const hidden = Math.max(0, rows.length - INITIAL_VISIBLE);

  return (
    <Card className="p-5 lg:col-span-2">
      <h2 className="font-serif text-lg mb-4">Aktivitäts-Timeline</h2>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Wird geladen …</p>
      ) : !rows.length ? (
        <p className="text-sm text-muted-foreground">Noch keine Aktivität.</p>
      ) : (
        <>
          <ol className="relative border-l-2 border-muted/60 ml-2 space-y-4">
            {visible.map((row) => {
              if (row.type === "score-group") {
                const open = !!openGroups[row.id];
                return (
                  <li key={row.id} className="ml-6 relative">
                    <span className={`absolute -left-[34px] flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-background ${COLOR.score}`}>
                      {ICON.score}
                    </span>
                    <button
                      onClick={() => setOpenGroups((p) => ({ ...p, [row.id]: !open }))}
                      className="text-sm w-full text-left hover:bg-muted/40 rounded px-2 -mx-2 py-1 transition"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {open ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
                        <span className="font-medium">
                          {row.total > 0 ? "+" : ""}{row.total} Score · {row.items.length} Änderungen
                        </span>
                        <Badge variant="outline" className="text-[10px] px-1 py-0">score</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 ml-5">
                        {formatDateCET(row.at)}
                      </p>
                    </button>
                    {open && (
                      <ul className="ml-5 mt-2 space-y-1 border-l border-muted/60 pl-3">
                        {row.items.map((g) => (
                          <li key={g.id} className="text-xs text-muted-foreground flex items-center gap-2">
                            <span className={`font-mono ${(g.scorePoints ?? 0) > 0 ? "text-violet-700" : "text-destructive"}`}>
                              {(g.scorePoints ?? 0) > 0 ? "+" : ""}{g.scorePoints}
                            </span>
                            <span className="text-foreground/80">{g.scoreReason ?? "—"}</span>
                            <span>· {formatTimeCET(g.at)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              }
              const it = row.item;
              return (
                <li key={it.id} className="ml-6 relative">
                  <span className={`absolute -left-[34px] flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-background ${COLOR[it.kind]}`}>
                    {ICON[it.kind]}
                  </span>
                  <div className="text-sm">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium capitalize">{it.title}</span>
                      <Badge variant="outline" className="text-[10px] px-1 py-0">{it.kind}</Badge>
                    </div>
                    {it.subtitle && <p className="text-foreground/80 whitespace-pre-wrap mt-0.5 line-clamp-3">{it.subtitle}</p>}
                    <p className="text-xs text-muted-foreground mt-1">
                      {formatDateTimeCET(it.at)}
                      {it.meta && <> · {it.meta}</>}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          {hidden > 0 && (
            <div className="mt-4 flex justify-center">
              <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
                {expanded ? "Einklappen" : `${hidden} weitere Einträge anzeigen`}
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
