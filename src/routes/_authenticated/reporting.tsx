import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useMemo } from "react";
import { Download, TrendingUp } from "lucide-react";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/reporting")({ component: Reporting });

const PERIODS = {
  "7d": { label: "Letzte 7 Tage", days: 7 },
  "30d": { label: "Letzte 30 Tage", days: 30 },
  "90d": { label: "Letzte 90 Tage", days: 90 },
  "365d": { label: "Letzte 12 Monate", days: 365 },
} as const;
type Period = keyof typeof PERIODS;

// Win-probability per stage position (used for forecast).
const STAGE_WIN_PROB: Record<number, number> = {
  1: 0.05, 2: 0.05, 3: 0.10, 4: 0.20, 5: 0.35,
  6: 0.45, 7: 0.65, 8: 0.80, 9: 1.00, 10: 0, 11: 0.10,
};

const fmtEUR = (n: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
const pct = (n: number, d: number) => (!d ? "—" : `${Math.round((n / d) * 100)}%`);

function downloadCSV(filename: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => {
    const s = String(c ?? "");
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(";")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function Reporting() {
  const [period, setPeriod] = useState<Period>("30d");
  const since = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - PERIODS[period].days);
    return d.toISOString();
  }, [period]);

  const { data, isLoading } = useQuery({
    queryKey: ["reporting", period],
    queryFn: async () => {
      const [stagesRes, dealsCreatedRes, dealsClosedRes, openDealsRes] = await Promise.all([
        supabase.from("pipeline_stages").select("id, name, position").order("position"),
        supabase.from("deals")
          .select("id, debt_amount, stage_id, won_at, lost_at, created_at, lead_source_id")
          .gte("created_at", since).is("deleted_at", null).limit(10000),
        supabase.from("deals")
          .select("id, debt_amount, won_at, lost_at, lead_source_id")
          .or(`won_at.gte.${since},lost_at.gte.${since}`).is("deleted_at", null).limit(10000),
        supabase.from("deals")
          .select("id, debt_amount, stage_id")
          .eq("status", "open" as any).is("deleted_at", null).limit(10000),
      ]);
      if (stagesRes.error) throw stagesRes.error;

      const stages = stagesRes.data ?? [];
      const stagePos = new Map(stages.map((s: any) => [s.id, s.position as number]));
      const stageName = new Map(stages.map((s: any) => [s.id, s.name as string]));

      // Funnel for created-in-period deals: how many reached each stage (or beyond)
      const created = dealsCreatedRes.data ?? [];
      const closed = dealsClosedRes.data ?? [];
      const open = openDealsRes.data ?? [];

      const totalCreated = created.length;
      const wonInPeriod = closed.filter((d: any) => d.won_at).length;
      const lostInPeriod = closed.filter((d: any) => d.lost_at).length;
      const wonValue = closed.filter((d: any) => d.won_at).reduce((a: number, d: any) => a + Number(d.debt_amount ?? 0), 0);

      // Funnel rows by stage position
      const funnelRows = stages
        .filter((s: any) => s.position >= 1 && s.position <= 9)
        .map((s: any) => {
          // count of created deals currently AT or PAST this stage (or won)
          const reached = created.filter((d: any) => {
            if (d.won_at) return true;
            const p = stagePos.get(d.stage_id) ?? 0;
            return p >= s.position;
          }).length;
          return { name: s.name, position: s.position, reached };
        });

      // Pipeline value & forecast (open deals)
      const pipelineValue = open.reduce((a: number, d: any) => a + Number(d.debt_amount ?? 0), 0);
      const forecastValue = open.reduce((a: number, d: any) => {
        const p = stagePos.get(d.stage_id) ?? 0;
        return a + Number(d.debt_amount ?? 0) * (STAGE_WIN_PROB[p] ?? 0);
      }, 0);

      // Stage breakdown for open pipeline
      const byStage = stages.map((s: any) => {
        const dealsAt = open.filter((d: any) => d.stage_id === s.id);
        const value = dealsAt.reduce((a: number, d: any) => a + Number(d.debt_amount ?? 0), 0);
        return { name: s.name, position: s.position, count: dealsAt.length, value };
      });

      // Lead-source breakdown of created deals
      const lsRes = await supabase.from("lead_sources").select("id, name");
      const lsName = new Map((lsRes.data ?? []).map((l: any) => [l.id, l.name as string]));
      const sourceMap = new Map<string, { name: string; count: number; won: number }>();
      for (const d of created) {
        const key = d.lead_source_id ?? "_none";
        if (!sourceMap.has(key)) sourceMap.set(key, { name: d.lead_source_id ? (lsName.get(d.lead_source_id) ?? "—") : "Ohne Quelle", count: 0, won: 0 });
        sourceMap.get(key)!.count++;
      }
      for (const d of closed) {
        if (!d.won_at) continue;
        const key = d.lead_source_id ?? "_none";
        if (!sourceMap.has(key)) sourceMap.set(key, { name: d.lead_source_id ? (lsName.get(d.lead_source_id) ?? "—") : "Ohne Quelle", count: 0, won: 0 });
        sourceMap.get(key)!.won++;
      }
      const sources = Array.from(sourceMap.values()).sort((a, b) => b.count - a.count);

      return {
        funnelRows, byStage, sources,
        kpis: {
          totalCreated, wonInPeriod, lostInPeriod, wonValue,
          pipelineValue, forecastValue,
          conversionRate: totalCreated ? wonInPeriod / totalCreated : 0,
        },
      };
    },
  });

  const maxFunnel = Math.max(1, ...(data?.funnelRows ?? []).map((r) => r.reached));
  const maxStage = Math.max(1, ...(data?.byStage ?? []).map((r) => r.value));

  const exportFunnel = () => {
    if (!data) return;
    downloadCSV(`funnel_${period}.csv`, [
      ["Stage", "Position", "Erreicht", "Conversion vom Start"],
      ...data.funnelRows.map((r) => [r.name, r.position, r.reached, pct(r.reached, data.funnelRows[0]?.reached ?? 0)]),
    ]);
  };
  const exportPipeline = () => {
    if (!data) return;
    downloadCSV(`pipeline.csv`, [
      ["Stage", "Position", "Anzahl Deals", "Wert (EUR)"],
      ...data.byStage.map((r) => [r.name, r.position, r.count, r.value]),
    ]);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl">Reporting</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Conversion-Funnel, Pipeline-Wert und Forecast ({PERIODS[period].label.toLowerCase()}).
          </p>
        </div>
        <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
          <SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(PERIODS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <ModuleExplainer
        intro="Reporting zeigt dir die Vertriebs-Performance auf einen Blick: Funnel-Conversion von der ersten Phase bis zum Abschluss, Pipeline-Wert nach Stufe und Forecast für den gewählten Zeitraum. Alle Zahlen sind klickbar und führen zu den zugrundeliegenden Leads."
        benefits={[
          "Datenbasis für Vertriebs-Meetings — keine manuellen Excel-Reports",
          "Engpässe im Funnel sofort erkennbar (welche Phase verliert die meisten Leads?)",
          "Forecast als Erwartungswert (Pipeline × Wahrscheinlichkeit) statt Bauchgefühl",
        ]}
        sections={[
          {
            title: "Kennzahlen",
            items: [
              { label: "Funnel-Conversion", description: "Übergangsraten zwischen Phasen (in %)." },
              { label: "Pipeline-Wert", description: "Summe offener Leads je Phase." },
              { label: "Forecast", description: "Erwartungswert: Wert × Abschlusswahrscheinlichkeit." },
              { label: "Won / Lost", description: "Abschluss-Quote im gewählten Zeitraum." },
              { label: "Aktivitäten", description: "Calls, Termine, Aufgaben pro Periode." },
            ],
          },
        ]}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPI label="Neue Leads" value={data?.kpis.totalCreated ?? 0} />
        <KPI label="Gewonnen" value={data?.kpis.wonInPeriod ?? 0}
          sub={pct(data?.kpis.wonInPeriod ?? 0, data?.kpis.totalCreated ?? 0) + " Conversion"} />
        <KPI label="Pipeline-Wert (offen)" value={fmtEUR(data?.kpis.pipelineValue ?? 0)} />
        <KPI label="Forecast (gewichtet)" value={fmtEUR(data?.kpis.forecastValue ?? 0)}
          icon={<TrendingUp className="h-4 w-4 text-emerald-600" />} />
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b flex items-center justify-between">
          <h2 className="font-serif text-lg">Conversion-Funnel</h2>
          <Button variant="ghost" size="sm" onClick={exportFunnel} disabled={!data}>
            <Download className="h-4 w-4 mr-2" /> CSV
          </Button>
        </div>
        {isLoading ? (
          <div className="p-6 text-sm text-muted-foreground">Wird geladen …</div>
        ) : !data?.funnelRows.length ? (
          <div className="p-6 text-sm text-muted-foreground">Keine Daten im Zeitraum.</div>
        ) : (
          <div className="p-5 space-y-2">
            {data.funnelRows.map((r) => {
              const w = (r.reached / maxFunnel) * 100;
              const conv = pct(r.reached, data.funnelRows[0].reached);
              return (
                <div key={r.position} className="grid grid-cols-12 items-center gap-3 text-sm">
                  <div className="col-span-4 truncate text-muted-foreground">{r.position}. {r.name}</div>
                  <div className="col-span-6 h-6 rounded bg-muted/40 overflow-hidden">
                    <div className="h-full bg-primary/80" style={{ width: `${w}%` }} />
                  </div>
                  <div className="col-span-1 text-right font-medium">{r.reached}</div>
                  <div className="col-span-1 text-right text-xs text-muted-foreground">{conv}</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b flex items-center justify-between">
          <h2 className="font-serif text-lg">Pipeline-Wert je Stage (offen)</h2>
          <Button variant="ghost" size="sm" onClick={exportPipeline} disabled={!data}>
            <Download className="h-4 w-4 mr-2" /> CSV
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2">Stage</th>
                <th className="text-right px-3 py-2">Deals</th>
                <th className="text-right px-3 py-2">Wert</th>
                <th className="text-left px-3 py-2 w-1/3">Verteilung</th>
                <th className="text-right px-4 py-2">Forecast (gew.)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(data?.byStage ?? []).map((r) => {
                const w = (r.value / maxStage) * 100;
                const prob = STAGE_WIN_PROB[r.position] ?? 0;
                return (
                  <tr key={r.position}>
                    <td className="px-4 py-2">{r.position}. {r.name}</td>
                    <td className="text-right px-3 py-2">{r.count}</td>
                    <td className="text-right px-3 py-2">{fmtEUR(r.value)}</td>
                    <td className="px-3 py-2">
                      <div className="h-2 rounded bg-muted/40 overflow-hidden">
                        <div className="h-full bg-primary/70" style={{ width: `${w}%` }} />
                      </div>
                    </td>
                    <td className="text-right px-4 py-2 text-emerald-700">{fmtEUR(r.value * prob)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b"><h2 className="font-serif text-lg">Lead-Quellen</h2></div>
        {!data?.sources.length ? (
          <div className="p-6 text-sm text-muted-foreground">Keine Daten.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px]">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-2">Quelle</th>
                  <th className="text-right px-3 py-2">Leads</th>
                  <th className="text-right px-3 py-2">Gewonnen</th>
                  <th className="text-right px-4 py-2">Conversion</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.sources.map((s, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2 font-medium">{s.name}</td>
                    <td className="text-right px-3 py-2">{s.count}</td>
                    <td className="text-right px-3 py-2 text-emerald-700">{s.won}</td>
                    <td className="text-right px-4 py-2">{pct(s.won, s.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="text-xs text-muted-foreground">
        Forecast = Summe (Deal-Wert × Wahrscheinlichkeit der jeweiligen Stage). Die Conversion bezieht sich auf neu erstellte Leads im Zeitraum.
      </p>
    </div>
  );
}

function KPI({ label, value, sub, icon }: { label: string; value: number | string; sub?: string; icon?: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
        {icon}
      </div>
      <p className="mt-2 font-serif text-3xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}
