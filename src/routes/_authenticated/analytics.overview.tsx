import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getOverviewKpis } from "@/lib/marketing-analytics.functions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowDownRight, ArrowUpRight, Minus, Download } from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid,
  BarChart, Bar,
} from "recharts";
import { downloadCSV } from "@/lib/csv";
import { KeywordCloud, HourHeatmap, ScoreHistogram } from "@/components/analytics/OverviewWidgets";

export const Route = createFileRoute("/_authenticated/analytics/overview")({
  component: OverviewPage,
});


function fmtEur(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
}
function fmtPct(n: number | null | undefined) {
  if (n == null) return "—";
  return `${n.toFixed(1).replace(".", ",")}%`;
}

function Delta({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="inline-flex items-center text-xs text-muted-foreground"><Minus className="h-3 w-3 mr-0.5" />—</span>;
  if (pct === 0) return <span className="inline-flex items-center text-xs text-muted-foreground"><Minus className="h-3 w-3 mr-0.5" />0%</span>;
  const up = pct > 0;
  return (
    <span className={`inline-flex items-center text-xs font-medium ${up ? "text-emerald-600" : "text-red-600"}`}>
      {up ? <ArrowUpRight className="h-3 w-3 mr-0.5" /> : <ArrowDownRight className="h-3 w-3 mr-0.5" />}
      {Math.abs(pct).toFixed(1).replace(".", ",")}%
    </span>
  );
}

function Kpi({ label, value, sub, delta }: { label: string; value: string; sub?: string; delta?: number | null }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="mt-1 flex items-baseline gap-2">
          <div className="text-2xl font-serif">{value}</div>
          {delta !== undefined && <Delta pct={delta ?? null} />}
        </div>
        {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
      </CardContent>
    </Card>
  );
}

function OverviewPage() {
  const { attr, days } = useSearch({ from: "/_authenticated/analytics" });
  const fn = useServerFn(getOverviewKpis);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["analytics-overview", days, attr],
    queryFn: () => fn({ data: { days, attribution: attr } }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-lg font-medium">Übersicht</h2>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1"
            disabled={!data}
            onClick={() => {
              if (!data) return;
              const k = data.kpis;
              const rows: (string | number | null)[][] = [
                ["Kennzahl", "Wert", "Vorperiode", "Δ %"],
                ["Leads", k.leads.value, k.leads.prev, k.leads.deltaPct ?? ""],
                ["Qualifiziert", k.qualified.value, k.qualified.prev, k.qualified.deltaPct ?? ""],
                ["Termine", k.appointments.value, k.appointments.prev, k.appointments.deltaPct ?? ""],
                ["Gewonnen", k.won.value, k.won.prev, k.won.deltaPct ?? ""],
                ["Wert gewonnen (EUR)", k.wonValueEur, "", ""],
                ["Spend (EUR)", k.spendEur, "", ""],
                ["CPL", k.cpl ?? "", "", ""],
                ["CPQ", k.cpq ?? "", "", ""],
                ["CPW", k.cpw ?? "", "", ""],
                [],
                ["Top-Kanäle"],
                ["utm_source", "Leads"],
                ...data.channels.map(c => [c.source, c.leads]),
                [],
                ["Schulden-Segmente"],
                ["Range", "Anzahl"],
                ...data.debtSegments.map(s => [s.range, s.count]),
                [],
                ["Leads pro Tag"],
                ["Datum", "Leads"],
                ...data.timeline.map(t => [t.date, t.leads]),
              ];
              downloadCSV(`marketing-overview_${days}d_${attr}.csv`, rows);
            }}>
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
        </div>
      </div>

      {/* Zeitraum-Picker liegt global im Analytics-Header. */}

      {isError && <Card><CardContent className="p-4 text-sm text-red-600">{(error as Error)?.message ?? "Fehler beim Laden."}</CardContent></Card>}

      {isLoading && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Leads" value={String(data.kpis.leads.value)} delta={data.kpis.leads.deltaPct} sub={`Vorperiode: ${data.kpis.leads.prev}`} />
            <Kpi label="Qualifiziert" value={String(data.kpis.qualified.value)} delta={data.kpis.qualified.deltaPct} sub={`Conv: ${fmtPct(data.kpis.convLeadToQual)}`} />
            <Kpi label="Termine" value={String(data.kpis.appointments.value)} delta={data.kpis.appointments.deltaPct} sub={`Conv: ${fmtPct(data.kpis.convQualToAppt)}`} />
            <Kpi label="Gewonnen" value={String(data.kpis.won.value)} delta={data.kpis.won.deltaPct} sub={`Conv: ${fmtPct(data.kpis.convApptToWon)}`} />
            <Kpi label="Spend (manuell)" value={fmtEur(data.kpis.spendEur)} sub={`Wert gewonnen: ${fmtEur(data.kpis.wonValueEur)}`} />
            <Kpi label="Cost / Lead" value={fmtEur(data.kpis.cpl)} />
            <Kpi label="Cost / Qualified" value={fmtEur(data.kpis.cpq)} />
            <Kpi label="Cost / Won" value={fmtEur(data.kpis.cpw)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardContent className="p-4">
                <div className="text-sm font-medium mb-3">Leads pro Tag</div>
                {data.timeline.length === 0 ? (
                  <div className="text-sm text-muted-foreground py-12 text-center">Noch keine Daten — warte auf ersten Webhook-Eingang.</div>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={data.timeline}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip contentStyle={{ fontSize: 12 }} />
                      <Line type="monotone" dataKey="leads" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="text-sm font-medium mb-3">Top-Kanäle (utm_source)</div>
                {data.channels.length === 0 ? (
                  <div className="text-sm text-muted-foreground py-8 text-center">Noch keine Touchpoints.</div>
                ) : (
                  <ul className="space-y-1.5">
                    {data.channels.map((c) => (
                      <li key={c.source} className="flex justify-between text-sm">
                        <span className="truncate">{c.source}</span>
                        <span className="tabular-nums text-muted-foreground">{c.leads}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-4">
              <div className="text-sm font-medium mb-3">Schulden-Segmente</div>
              {data.debtSegments.length === 0 ? (
                <div className="text-sm text-muted-foreground py-8 text-center">Keine Lead-Daten im Zeitraum.</div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={data.debtSegments}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ fontSize: 12 }} />
                    <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="p-4">
                <div className="text-sm font-medium mb-3">Lead-Score-Verteilung</div>
                <ScoreHistogram
                  bins={data.scoreHistogram?.bins ?? []}
                  scoredLeads={data.scoreHistogram?.scoredLeads ?? 0}
                  totalLeads={data.scoreHistogram?.totalLeads ?? 0}
                />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-sm font-medium mb-3">Lead-Eingang nach Wochentag × Stunde</div>
                <HourHeatmap cells={data.hourHeatmap ?? []} />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="p-4">
                <div className="text-sm font-medium mb-3">Länder (Schuldenstaat)</div>
                {(data.countries ?? []).length === 0 ? (
                  <div className="text-sm text-muted-foreground py-8 text-center">Keine Länderdaten.</div>
                ) : (
                  <ul className="space-y-1.5">
                    {data.countries!.map((c: any) => (
                      <li key={c.country} className="flex justify-between text-sm">
                        <span className="truncate">{c.country}</span>
                        <span className="tabular-nums text-muted-foreground">{c.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-sm font-medium mb-3">Geräte (aus Touchpoints)</div>
                {(data.devices ?? []).length === 0 ? (
                  <div className="text-sm text-muted-foreground py-8 text-center">Keine Gerätedaten.</div>
                ) : (
                  <ul className="space-y-1.5">
                    {data.devices!.map((d: any) => (
                      <li key={d.device} className="flex justify-between text-sm">
                        <span className="truncate">{d.device === "ios" ? "iOS (gbraid)" : d.device === "web" ? "Web (Klick-IDs)" : d.device === "web_to_app" ? "Web → App (wbraid)" : d.device}</span>
                        <span className="tabular-nums text-muted-foreground">{d.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-baseline justify-between mb-3">
                <div className="text-sm font-medium">Keywords / UTM-Terms</div>
                <div className="text-xs text-muted-foreground">aus utm_term, utm_campaign, utm_content</div>
              </div>
              <KeywordCloud keywords={data.keywords ?? []} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
