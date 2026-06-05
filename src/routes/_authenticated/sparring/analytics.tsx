import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { fetchDrillAnalytics, buildTrainingPlanFromCalls } from "@/lib/sparring.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ModuleExplainer } from "@/components/ModuleExplainer";
import { toast } from "sonner";
import { ArrowRight, BarChart3, Loader2, TrendingUp, TrendingDown, Minus, Info, AlertTriangle, CheckCircle2, Dumbbell } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export const Route = createFileRoute("/_authenticated/sparring/analytics")({
  component: AnalyticsPage,
  head: () => ({
    meta: [
      { title: "Drill-Analytics · Sparring" },
      {
        name: "description",
        content:
          "KPI-Heatmap und Pattern-Detection deiner Einwand-Drill-Versuche: Schwächste Kategorie, Verlaufstrend und wiederkehrende Coaching-Hinweise.",
      },
    ],
  }),
});

type Data = Awaited<ReturnType<typeof fetchDrillAnalytics>>;

function AnalyticsPage() {
  const fetchAnalytics = useServerFn(fetchDrillAnalytics);
  const buildPlan = useServerFn(buildTrainingPlanFromCalls);
  const navigate = useNavigate();
  const [scope, setScope] = useState<"me" | "org">("me");
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [planLoading, setPlanLoading] = useState(false);

  const startPlan = async () => {
    setPlanLoading(true);
    try {
      const r = await buildPlan({ data: { scope, days, topN: 3 } });
      if (!r.seedIds || r.seedIds.length === 0) {
        toast.error("Noch nicht genug Real-Call-Schwächen gefunden, um einen Plan zu starten.");
        return;
      }
      toast.success(`Trainingsplan mit ${r.seedIds.length} Einwänden wird gestartet …`);
      navigate({ to: "/sparring/drill", search: { seeds: r.seedIds.join(",") } as any });
    } catch (e: any) {
      toast.error("Trainingsplan fehlgeschlagen: " + (e?.message ?? "Fehler"));
    } finally {
      setPlanLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAnalytics({ data: { scope, days } })
      .then((r) => { if (!cancelled) setData(r); })
      .catch((e) => console.error("analytics", e))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [scope, days, fetchAnalytics]);

  return (
    <div className="mx-auto w-full px-4 sm:px-6 max-w-6xl py-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" />
            Drill-Analytics
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            KPI-Heatmap, Verlaufstrend und automatische Coaching-Hinweise auf Basis deiner Einwand-Drill-Versuche.
          </p>
        </div>
        <Link to="/sparring/drill">
          <Button variant="outline" size="sm">Zum Drill <ArrowRight className="h-4 w-4 ml-1" /></Button>
        </Link>
      </div>

      <ModuleExplainer
        title="Was du hier siehst — Drill + Real-Calls auf einer Skala"
        intro="Drill-Analytics aggregiert deine Einwand-Drill-Versuche UND deine echten Call-Sessions auf der gleichen 0–100 Skala. So siehst du, ob das Training tatsächlich im echten Gespräch ankommt — und wo der Transfer noch fehlt."
        benefits={[
          "Eine Skala, eine Sprache: Drill-Ø und Real-Call-Ø sind direkt vergleichbar",
          "KPI-Heatmap nach Einwand-Kategorie zeigt die schwächste Disziplin",
          "Coaching-Hinweise aus Drills + echten Calls werden zusammengeführt",
          "Gap-Alert: wenn Drill und Real-Call um ≥ 15 Punkte auseinanderdriften",
        ]}
        sections={[
          {
            title: "KPI-Quellen",
            items: [
              { label: "Drill-Versuche", description: "Score aus 4-Schritt-Einwandbehandlung pro Antwort." },
              { label: "Real-Call Ø", description: "overall_score aus Post-Call-Coach (Live-Calls)." },
              { label: "Discovery / Einwände / Abschluss", description: "Sub-Scores aus dem Post-Call-Coach pro echtem Gespräch." },
              { label: "Trend (7d vs Vorwoche)", description: "Veränderung des Drill-Schnitts der letzten 7 Tage." },
            ],
          },
          {
            title: "Wie Hinweise entstehen",
            items: [
              { label: "Wiederkehrende Schwächen", description: "Häufige improvements / weaknesses werden gezählt und gerankt." },
              { label: "Schwächste Kategorie", description: "Kategorie mit niedrigstem Ø-Score < 65." },
              { label: "Gap Drill↔Real-Call", description: "|Drill-Ø − Real-Call-Ø| ≥ 15 → Transfer-Hinweis.", tone: "warn" },
              { label: "Volumen", description: "< 8 Versuche → Hinweis auf geringe Aussagekraft." },
            ],
          },
        ]}
        footnote={'Scope „Nur ich" zeigt deine eigenen Daten, „Gesamte Org" aggregiert über alle Mitglieder (RLS-konform).'}
      />


      <div className="flex flex-wrap gap-2">
        <div className="flex rounded-md border bg-card overflow-hidden">
          {(["me", "org"] as const).map(s => (
            <button
              key={s}
              onClick={() => setScope(s)}
              className={`px-3 py-1.5 text-sm transition-colors ${scope === s ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {s === "me" ? "Nur ich" : "Gesamte Org"}
            </button>
          ))}
        </div>
        <div className="flex rounded-md border bg-card overflow-hidden">
          {[7, 30, 90].map(d => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 text-sm transition-colors ${days === d ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {d} Tage
            </button>
          ))}
        </div>
      </div>

      {loading && !data ? (
        <Card className="p-10 flex items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Lade Analytics …
        </Card>
      ) : !data ? null : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiTile label="Versuche" value={data.totals.attempts.toString()} />
            <KpiTile label="Ø Score" value={`${data.totals.overallAvg}/100`} />
            <KpiTile
              label="Trend (7d vs Vorwoche)"
              value={`${data.totals.trendDelta >= 0 ? "+" : ""}${data.totals.trendDelta}`}
              icon={data.totals.trendDelta > 0 ? <TrendingUp className="h-4 w-4 text-emerald-500" /> :
                    data.totals.trendDelta < 0 ? <TrendingDown className="h-4 w-4 text-amber-500" /> :
                    <Minus className="h-4 w-4 text-muted-foreground" />}
            />
          </div>

          {data.calls && data.calls.count > 0 && (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm font-medium">Real-Call KPIs (gleiche Skala wie Drill)</div>
                <Badge variant="outline" className="text-xs">{data.calls.count} Calls</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <MiniKpi label="Ø Real-Call" value={`${data.calls.avg}/100`} highlight />
                <MiniKpi label="Discovery" value={`${data.calls.breakdown.discovery}`} />
                <MiniKpi label="Einwände" value={`${data.calls.breakdown.objection}`} />
                <MiniKpi label="Abschluss" value={`${data.calls.breakdown.closing}`} />
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Drill-Ø {data.totals.overallAvg} · Real-Call-Ø {data.calls.avg} · Δ {data.calls.avg - data.totals.overallAvg >= 0 ? "+" : ""}{data.calls.avg - data.totals.overallAvg}
              </p>
            </Card>
          )}

          {data.hints.length > 0 && (
            <Card className="p-4">
              <div className="text-sm font-medium mb-3">Coaching-Hinweise</div>
              <ul className="space-y-2">
                {data.hints.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    {h.tone === "good" ? <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-500 shrink-0" /> :
                     h.tone === "warn" ? <AlertTriangle className="h-4 w-4 mt-0.5 text-amber-500 shrink-0" /> :
                     <Info className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />}
                    <span>{h.text}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-4">
            <div className="text-sm font-medium mb-3">Verlauf (täglicher Ø-Score)</div>
            {data.trend.length === 0 ? (
              <p className="text-sm text-muted-foreground">Noch keine Daten im Zeitraum.</p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.trend}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 6,
                        fontSize: 12,
                      }}
                    />
                    <Line type="monotone" dataKey="avg" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="text-sm font-medium mb-3">KPI-Heatmap nach Kategorie</div>
            {data.heatmap.length === 0 ? (
              <p className="text-sm text-muted-foreground">Noch keine Daten im Zeitraum.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.heatmap.map((h) => (
                  <div key={h.category} className="flex items-center gap-3 p-2 rounded border bg-card">
                    <div
                      className="w-2 h-10 rounded-sm shrink-0"
                      style={{ background: scoreColor(h.avg) }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{h.category}</div>
                      <div className="text-xs text-muted-foreground">{h.count} Versuch{h.count === 1 ? "" : "e"}</div>
                    </div>
                    <Badge variant="outline" className="font-mono">{h.avg}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {data.topImprovements.length > 0 && (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
                <div className="text-sm font-medium">Wiederkehrende Verbesserungsvorschläge</div>
                {data.calls && data.calls.count >= 2 && (
                  <Button size="sm" onClick={startPlan} disabled={planLoading}>
                    {planLoading ? (
                      <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" />Plan wird gebaut …</>
                    ) : (
                      <><Dumbbell className="h-4 w-4 mr-1.5" />Trainingsplan starten (Top 3)</>
                    )}
                  </Button>
                )}
              </div>
              <ul className="space-y-1.5">
                {data.topImprovements.map((t, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 text-sm">
                    <span className="flex-1">{t.text}</span>
                    <Badge variant="secondary">{t.count}×</Badge>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground mt-3">
                Der Trainingsplan übernimmt die Top-3 wiederkehrenden Real-Call-Schwächen als erste Drill-Runden und ergänzt sie mit weiteren Einwänden aus deiner Bibliothek.
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function KpiTile({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <Card className="p-4 min-w-0">
      <div className="text-xs uppercase tracking-wide text-muted-foreground flex items-center gap-1.5 break-words">
        <span className="break-words">{label}</span> {icon}
      </div>
      <div className="text-2xl font-semibold mt-1 truncate">{value}</div>
    </Card>
  );
}

function MiniKpi({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-md border p-2 ${highlight ? "bg-primary/5 border-primary/30" : "bg-card"}`}>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-lg font-mono tabular-nums">{value}</div>
    </div>
  );
}

function scoreColor(score: number): string {
  if (score >= 80) return "hsl(142 70% 45%)";
  if (score >= 65) return "hsl(80 65% 50%)";
  if (score >= 50) return "hsl(40 90% 55%)";
  return "hsl(0 75% 55%)";
}
