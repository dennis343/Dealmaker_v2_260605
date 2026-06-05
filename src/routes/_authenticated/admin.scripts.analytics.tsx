// Skript-Performance-Analytics: Aggregate aus call_script_section_events.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BarChart3, ArrowLeft, TrendingUp, Clock, Target, Sparkles, ThumbsUp, ThumbsDown } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/scripts/analytics")({
  component: ScriptAnalyticsPage,
  head: () => ({ meta: [{ title: "Skript-Performance" }] }),
});

type Summary = {
  organization_id: string;
  script_id: string;
  script_name: string | null;
  script_type: string | null;
  run_count: number;
  distinct_deals: number;
  won_events: number;
  lost_events: number;
  avg_section_duration_sec: number | null;
  total_seconds: number | null;
  section_play_count: number;
  auto_jumps: number;
  avg_confidence: number | null;
};

type VersionRow = {
  script_id: string;
  version_no: number;
  run_count: number;
  distinct_deals: number;
  win_rate_pct: number | null;
  avg_section_duration_sec: number | null;
  total_seconds: number | null;
  auto_jumps: number;
  manual_jumps: number;
};

type SectionRow = {
  script_id: string;
  version_no: number | null;
  section_id: string;
  section_title: string | null;
  plays: number;
  avg_duration_sec: number | null;
  quick_exits: number;
};

type CoachRow = {
  organization_id: string;
  script_id: string;
  script_name: string | null;
  script_type: string | null;
  version_no: number | null;
  tip_count: number;
  helpful_count: number;
  not_helpful_count: number;
  rated_count: number;
  helpful_rate_pct: number | null;
  warnings: number;
  opportunities: number;
  infos: number;
  avg_seconds_to_tip: number | null;
  run_count: number;
  tips_per_run: number | null;
  won_deals: number;
  lost_deals: number;
  win_rate_pct: number | null;
};

type CoachHeatRow = {
  organization_id: string;
  script_id: string;
  version_no: number | null;
  section_id: string;
  section_title: string | null;
  tip_count: number;
  warnings: number;
  opportunities: number;
  infos: number;
  helpful_count: number;
  not_helpful_count: number;
  rated_count: number;
  helpful_rate_pct: number | null;
  avg_seconds_to_tip: number | null;
};

type CoachTimelineRow = {
  organization_id: string;
  script_id: string;
  version_no: number | null;
  day: string;
  tip_count: number;
  helpful_count: number;
  not_helpful_count: number;
  rated_count: number;
  helpful_rate_pct: number | null;
};

function fmtSec(s: number | null | undefined) {
  if (s == null) return "—";
  if (s < 60) return `${s.toFixed(0)} s`;
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, "0")} min`;
}

function ScriptAnalyticsPage() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;

  const { data: summary } = useQuery<Summary[]>({
    queryKey: ["script-analytics-summary", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("v_script_analytics_summary" as any)
        .select("*")
        .eq("organization_id", orgId!)
        .order("run_count", { ascending: false });
      return ((data ?? []) as unknown as Summary[]);
    },
  });

  const { data: versions } = useQuery<VersionRow[]>({
    queryKey: ["script-analytics-versions", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("v_script_version_comparison" as any)
        .select("*")
        .eq("organization_id", orgId!)
        .order("script_id")
        .order("version_no", { ascending: false });
      return ((data ?? []) as unknown as VersionRow[]);
    },
  });

  const { data: sections } = useQuery<SectionRow[]>({
    queryKey: ["script-analytics-sections", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("v_script_section_breakdown" as any)
        .select("*")
        .eq("organization_id", orgId!);
      return ((data ?? []) as unknown as SectionRow[]);
    },
  });

  const { data: coach } = useQuery<CoachRow[]>({
    queryKey: ["script-coach-analytics", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("v_script_coach_analytics" as any)
        .select("*")
        .eq("organization_id", orgId!)
        .order("script_id")
        .order("version_no", { ascending: false });
      return ((data ?? []) as unknown as CoachRow[]);
    },
  });

  const { data: heatmap } = useQuery<CoachHeatRow[]>({
    queryKey: ["script-coach-heatmap", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("v_script_coach_section_heatmap" as any)
        .select("*")
        .eq("organization_id", orgId!);
      return ((data ?? []) as unknown as CoachHeatRow[]);
    },
  });

  const { data: timeline } = useQuery<CoachTimelineRow[]>({
    queryKey: ["script-coach-timeline", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase
        .from("v_script_coach_timeline" as any)
        .select("*")
        .eq("organization_id", orgId!)
        .order("day", { ascending: true });
      return ((data ?? []) as unknown as CoachTimelineRow[]);
    },
  });

  const versionsByScript = new Map<string, VersionRow[]>();
  (versions ?? []).forEach((v) => {
    if (!versionsByScript.has(v.script_id)) versionsByScript.set(v.script_id, []);
    versionsByScript.get(v.script_id)!.push(v);
  });
  const sectionsByScript = new Map<string, SectionRow[]>();
  (sections ?? []).forEach((s) => {
    if (!sectionsByScript.has(s.script_id)) sectionsByScript.set(s.script_id, []);
    sectionsByScript.get(s.script_id)!.push(s);
  });
  const coachByScript = new Map<string, CoachRow[]>();
  (coach ?? []).forEach((c) => {
    if (!coachByScript.has(c.script_id)) coachByScript.set(c.script_id, []);
    coachByScript.get(c.script_id)!.push(c);
  });
  const heatByScript = new Map<string, CoachHeatRow[]>();
  (heatmap ?? []).forEach((h) => {
    if (!heatByScript.has(h.script_id)) heatByScript.set(h.script_id, []);
    heatByScript.get(h.script_id)!.push(h);
  });
  const timelineByScript = new Map<string, CoachTimelineRow[]>();
  (timeline ?? []).forEach((t) => {
    if (!timelineByScript.has(t.script_id)) timelineByScript.set(t.script_id, []);
    timelineByScript.get(t.script_id)!.push(t);
  });

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex items-center gap-3 flex-wrap">
        <Link to="/_authenticated/admin/scripts" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" /> zurück zu Skripten
        </Link>
      </div>
      <div>
        <h1 className="font-serif text-2xl flex items-center gap-2">
          <BarChart3 className="h-5 w-5" /> Skript-Performance
        </h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Welche Skripte und Versionen funktionieren am besten? Aggregiert aus den Live-Calls
          deiner Org, abhängig von deinen Berechtigungen (eigene Calls vs. Team-Sicht).
        </p>
      </div>

      {!summary?.length ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Noch keine Auswertungen — sobald der Teleprompter in Calls genutzt wird, erscheinen hier
          Sektionsdauern, Win-Rates und A/B-Vergleiche der Versionen.
        </Card>
      ) : (
        <div className="space-y-4">
          {summary.map((s) => {
            const winRate =
              s.distinct_deals > 0
                ? Math.round((100 * s.won_events) / Math.max(1, s.won_events + s.lost_events + s.distinct_deals - s.won_events - s.lost_events))
                : null;
            const ver = versionsByScript.get(s.script_id) ?? [];
            const secs = (sectionsByScript.get(s.script_id) ?? [])
              .sort((a, b) => (b.quick_exits / Math.max(1, b.plays)) - (a.quick_exits / Math.max(1, a.plays)))
              .slice(0, 5);
            const coachRows = (coachByScript.get(s.script_id) ?? [])
              .slice()
              .sort((a, b) => (b.version_no ?? 0) - (a.version_no ?? 0));
            // Heatmap: aggregiere über alle Versionen pro Sektion, sortiert nach Tipp-Anzahl.
            const heatRaw = heatByScript.get(s.script_id) ?? [];
            const heatAgg = new Map<string, CoachHeatRow>();
            for (const h of heatRaw) {
              const cur = heatAgg.get(h.section_id);
              if (!cur) { heatAgg.set(h.section_id, { ...h, version_no: null }); continue; }
              cur.tip_count += h.tip_count;
              cur.warnings += h.warnings;
              cur.opportunities += h.opportunities;
              cur.infos += h.infos;
              cur.helpful_count += h.helpful_count;
              cur.not_helpful_count += h.not_helpful_count;
              cur.rated_count += h.rated_count;
              cur.helpful_rate_pct = cur.rated_count > 0
                ? Math.round((1000 * cur.helpful_count) / cur.rated_count) / 10
                : null;
            }
            const heatRows = Array.from(heatAgg.values())
              .sort((a, b) => b.tip_count - a.tip_count)
              .slice(0, 8);
            const maxTips = heatRows[0]?.tip_count ?? 0;
            // Timeline: aggregiere alle Versionen pro Tag.
            const timeRaw = timelineByScript.get(s.script_id) ?? [];
            const timeAgg = new Map<string, CoachTimelineRow>();
            for (const t of timeRaw) {
              const cur = timeAgg.get(t.day);
              if (!cur) { timeAgg.set(t.day, { ...t, version_no: null }); continue; }
              cur.tip_count += t.tip_count;
              cur.helpful_count += t.helpful_count;
              cur.not_helpful_count += t.not_helpful_count;
              cur.rated_count += t.rated_count;
              cur.helpful_rate_pct = cur.rated_count > 0
                ? Math.round((1000 * cur.helpful_count) / cur.rated_count) / 10
                : null;
            }
            const timeRows = Array.from(timeAgg.values()).sort((a, b) => a.day.localeCompare(b.day)).slice(-21);
            const maxTimeTips = Math.max(1, ...timeRows.map((t) => t.tip_count));
            return (
              <Card key={s.script_id} className="p-4 space-y-4">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <div className="font-serif text-lg">{s.script_name ?? "—"}</div>
                    <div className="text-[11px] text-muted-foreground uppercase">{s.script_type}</div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <Stat icon={<TrendingUp className="h-3.5 w-3.5" />} label="Runs" value={String(s.run_count)} />
                    <Stat icon={<Target className="h-3.5 w-3.5" />} label="Deals (won)" value={`${s.distinct_deals} (${s.won_events})`} />
                    <Stat icon={<Clock className="h-3.5 w-3.5" />} label="Ø Sektion" value={fmtSec(Number(s.avg_section_duration_sec))} />
                    <Stat icon={<BarChart3 className="h-3.5 w-3.5" />} label="Auto-Jumps" value={`${s.auto_jumps}/${s.section_play_count}`} />
                  </div>
                </div>

                {ver.length > 1 && (
                  <div>
                    <div className="text-xs uppercase text-muted-foreground mb-1.5">A/B-Vergleich der Versionen</div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="text-[10px] uppercase text-muted-foreground border-b">
                          <tr>
                            <th className="text-left py-1">Version</th>
                            <th className="text-right py-1">Runs</th>
                            <th className="text-right py-1">Deals</th>
                            <th className="text-right py-1">Win-Rate</th>
                            <th className="text-right py-1">Ø Sektion</th>
                            <th className="text-right py-1">Auto / Manuell</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ver.map((v) => (
                            <tr key={v.version_no} className="border-b last:border-0">
                              <td className="py-1.5"><Badge variant="outline" className="text-[10px]">v{v.version_no}</Badge></td>
                              <td className="text-right tabular-nums">{v.run_count}</td>
                              <td className="text-right tabular-nums">{v.distinct_deals}</td>
                              <td className="text-right tabular-nums">{v.win_rate_pct == null ? "—" : `${v.win_rate_pct}%`}</td>
                              <td className="text-right tabular-nums">{fmtSec(Number(v.avg_section_duration_sec))}</td>
                              <td className="text-right tabular-nums">{v.auto_jumps} / {v.manual_jumps}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {secs.length > 0 && (
                  <div>
                    <div className="text-xs uppercase text-muted-foreground mb-1.5">Top-Sektionen mit schnellen Exits (&lt;8 s)</div>
                    <ul className="space-y-1">
                      {secs.map((sec) => {
                        const ratio = sec.plays > 0 ? Math.round((100 * sec.quick_exits) / sec.plays) : 0;
                        return (
                          <li key={`${sec.section_id}-${sec.version_no}`} className="text-xs flex items-center justify-between border rounded px-2 py-1">
                            <span className="truncate">
                              <span className="text-muted-foreground">v{sec.version_no} · </span>
                              {sec.section_title || sec.section_id}
                            </span>
                            <span className="text-muted-foreground tabular-nums">
                              {sec.quick_exits}/{sec.plays} ({ratio}%) · Ø {fmtSec(Number(sec.avg_duration_sec))}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                {coachRows.length > 0 && (
                  <div>
                    <div className="text-xs uppercase text-muted-foreground mb-1.5 flex items-center gap-1.5">
                      <Sparkles className="h-3 w-3" /> Live-Coach-Auswertung
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="text-[10px] uppercase text-muted-foreground border-b">
                          <tr>
                            <th className="text-left py-1">Version</th>
                            <th className="text-right py-1">Tipps</th>
                            <th className="text-right py-1">Runs</th>
                            <th className="text-right py-1">Tipps / Run</th>
                            <th className="text-right py-1">Ø Sek. → Tipp</th>
                            <th className="text-right py-1">Warn / Chance / Info</th>
                            <th className="text-right py-1">Hilfsquote</th>
                            <th className="text-right py-1">Win-Rate</th>
                          </tr>
                        </thead>
                        <tbody>
                          {coachRows.map((c) => (
                            <tr key={`${c.script_id}-${c.version_no ?? "x"}`} className="border-b last:border-0">
                              <td className="py-1.5">
                                <Badge variant="outline" className="text-[10px]">
                                  v{c.version_no ?? "—"}
                                </Badge>
                              </td>
                              <td className="text-right tabular-nums">{c.tip_count}</td>
                              <td className="text-right tabular-nums">{c.run_count}</td>
                              <td className="text-right tabular-nums">{c.tips_per_run ?? "—"}</td>
                              <td className="text-right tabular-nums">{c.avg_seconds_to_tip == null ? "—" : `${Number(c.avg_seconds_to_tip).toFixed(0)} s`}</td>
                              <td className="text-right tabular-nums">{c.warnings} / {c.opportunities} / {c.infos}</td>
                              <td className="text-right tabular-nums">
                                {c.helpful_rate_pct == null ? (
                                  <span className="text-muted-foreground">—</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1">
                                    <ThumbsUp className="h-3 w-3 text-emerald-600" />
                                    {c.helpful_rate_pct}%
                                    <span className="text-muted-foreground text-[10px]">
                                      ({c.helpful_count}/{c.rated_count})
                                    </span>
                                  </span>
                                )}
                              </td>
                              <td className="text-right tabular-nums">
                                {c.win_rate_pct == null ? "—" : `${c.win_rate_pct}%`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {coachRows.some((c) => c.not_helpful_count > 0) && (
                      <div className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                        <ThumbsDown className="h-3 w-3" />
                        Tipps mit „nicht hilfreich"-Feedback fließen in die nächste Iteration des Coach-Prompts ein.
                      </div>
                    )}
                  </div>
                )}
                {heatRows.length > 0 && (
                  <div>
                    <div className="text-xs uppercase text-muted-foreground mb-1.5 flex items-center gap-1.5">
                      <Sparkles className="h-3 w-3" /> Coach-Heatmap je Sektion
                    </div>
                    <ul className="space-y-1">
                      {heatRows.map((h) => {
                        const widthPct = maxTips > 0 ? Math.round((100 * h.tip_count) / maxTips) : 0;
                        const helpful = h.helpful_rate_pct;
                        const helpfulColor =
                          helpful == null
                            ? "text-muted-foreground"
                            : helpful >= 66
                            ? "text-emerald-600"
                            : helpful >= 33
                            ? "text-amber-600"
                            : "text-red-600";
                        return (
                          <li key={h.section_id} className="text-xs border rounded px-2 py-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium">{h.section_title || h.section_id}</span>
                              <span className="text-muted-foreground tabular-nums whitespace-nowrap">
                                {h.tip_count} · ⚠ {h.warnings} · ✦ {h.opportunities} ·{" "}
                                <span className={helpfulColor}>{helpful == null ? "—" : `${helpful}%`}</span>
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 bg-muted rounded overflow-hidden">
                              <div
                                className="h-full bg-primary/70"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <div className="text-[10px] text-muted-foreground mt-1">
                      Sektionen mit den meisten Coach-Tipps. Hilfsquote zeigt, wie nützlich die Tipps in dieser Sektion bewertet werden.
                    </div>
                  </div>
                )}
                {timeRows.length > 1 && (
                  <div>
                    <div className="text-xs uppercase text-muted-foreground mb-1.5">
                      Coach-Tipps Verlauf (letzte {timeRows.length} Tage mit Tipps)
                    </div>
                    <div className="flex items-end gap-0.5 h-20">
                      {timeRows.map((t) => {
                        const h = Math.max(2, Math.round((100 * t.tip_count) / maxTimeTips));
                        const helpful = t.helpful_rate_pct;
                        const color =
                          helpful == null
                            ? "bg-muted-foreground/40"
                            : helpful >= 66
                            ? "bg-emerald-500/70"
                            : helpful >= 33
                            ? "bg-amber-500/70"
                            : "bg-red-500/70";
                        return (
                          <div
                            key={t.day}
                            title={`${t.day}: ${t.tip_count} Tipps · Hilfsquote ${helpful ?? "—"}${helpful == null ? "" : "%"} (${t.helpful_count}/${t.rated_count})`}
                            className={`flex-1 min-w-[4px] rounded-t ${color}`}
                            style={{ height: `${h}%` }}
                          />
                        );
                      })}
                    </div>
                    <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                      <span>{timeRows[0]?.day}</span>
                      <span>{timeRows[timeRows.length - 1]?.day}</span>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="border rounded-md px-2 py-1.5">
      <div className="text-[9px] uppercase text-muted-foreground flex items-center justify-center gap-1">{icon}{label}</div>
      <div className="font-serif text-sm tabular-nums">{value}</div>
    </div>
  );
}
