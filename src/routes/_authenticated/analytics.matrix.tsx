import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMatrix } from "@/lib/marketing-analytics.functions";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type RowDim = "debt_range" | "person_type" | "lead_type";
type ColDim = "utm_source" | "device_type" | "utm_medium";
type Metric = "leads" | "qualified" | "won" | "convLW";

export const Route = createFileRoute("/_authenticated/analytics/matrix")({
  component: MatrixPage,
});
const ROW_LABELS: Record<RowDim, string> = { debt_range: "Schulden-Segment", person_type: "Personen-Typ", lead_type: "Lead-Typ" };
const COL_LABELS: Record<ColDim, string> = { utm_source: "Quelle", device_type: "Gerät", utm_medium: "Medium" };
const METRIC_LABELS: Record<Metric, string> = { leads: "Leads", qualified: "Qualifizierte", won: "Gewonnen", convLW: "Conversion L→W (%)" };

function fmt(v: number | null, metric: Metric) {
  if (v == null) return "—";
  if (metric === "convLW") return `${v.toFixed(1).replace(".", ",")}%`;
  return v.toLocaleString("de-DE");
}

function MatrixPage() {
  const { attr, days } = useSearch({ from: "/_authenticated/analytics" });
  const [rowDim, setRowDim] = useState<RowDim>("debt_range");
  const [colDim, setColDim] = useState<ColDim>("utm_source");
  const [metric, setMetric] = useState<Metric>("leads");

  const fn = useServerFn(getMatrix);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["analytics-matrix", days, rowDim, colDim, metric, attr],
    queryFn: () => fn({ data: { days, rowDim, colDim, metric, attribution: attr } }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 justify-between">
        <h2 className="text-lg font-medium">Matrix</h2>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
          <Select value={rowDim} onValueChange={(v) => setRowDim(v as RowDim)}>
            <SelectTrigger className="h-8 w-full sm:w-[170px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(ROW_LABELS) as RowDim[]).map(k => <SelectItem key={k} value={k}>Zeilen: {ROW_LABELS[k]}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={colDim} onValueChange={(v) => setColDim(v as ColDim)}>
            <SelectTrigger className="h-8 w-full sm:w-[150px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(COL_LABELS) as ColDim[]).map(k => <SelectItem key={k} value={k}>Spalten: {COL_LABELS[k]}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={metric} onValueChange={(v) => setMetric(v as Metric)}>
            <SelectTrigger className="h-8 w-full sm:w-[180px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(METRIC_LABELS) as Metric[]).map(k => <SelectItem key={k} value={k}>Metrik: {METRIC_LABELS[k]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {isError && <Card><CardContent className="p-4 text-sm text-red-600">{(error as Error)?.message}</CardContent></Card>}
      {isLoading && <Skeleton className="h-72" />}

      {data && (
        <Card>
          <CardContent className="p-4">
            {data.rows.length === 0 ? (
              <div className="text-sm text-muted-foreground py-12 text-center">Noch keine Daten — warte auf ersten Webhook-Eingang.</div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr>
                        <th className="text-left p-2 sticky left-0 bg-card z-10 align-bottom">
                          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{ROW_LABELS[rowDim]}</div>
                          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">↓ \ {COL_LABELS[colDim]} →</div>
                        </th>
                        {data.cols.map(c => (
                          <th key={c} className="p-2 text-right font-medium text-muted-foreground whitespace-nowrap">{c}</th>
                        ))}
                        <th className="p-2 text-right font-semibold whitespace-nowrap border-l">Σ Zeile</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.cells.map((row) => {
                        const rowSum = row.values.reduce((s, v) => s + (v.raw?.leads ?? 0), 0);
                        const rowQ = row.values.reduce((s, v) => s + (v.raw?.qualified ?? 0), 0);
                        const rowW = row.values.reduce((s, v) => s + (v.raw?.won ?? 0), 0);
                        return (
                          <tr key={row.row} className="border-t">
                            <td className="p-2 font-medium sticky left-0 bg-card z-10">{row.row}</td>
                            {row.values.map(({ col, value, raw }) => {
                              const intensity = data.max > 0 && value != null ? Math.min(1, value / data.max) : 0;
                              const bg = intensity > 0
                                ? `color-mix(in oklch, hsl(var(--primary)) ${Math.round(intensity * 75)}%, transparent)`
                                : undefined;
                              const fg = intensity > 0.55 ? "hsl(var(--primary-foreground))" : undefined;
                              const pctOfMax = data.max > 0 && value != null ? `${((value / data.max) * 100).toFixed(0)}% vom Max` : "";
                              const tooltip = raw
                                ? `${row.row} × ${col}\n${METRIC_LABELS[metric]}: ${fmt(value, metric)}${pctOfMax ? ` (${pctOfMax})` : ""}\n— ${raw.leads} Leads · ${raw.qualified} qual. · ${raw.won} won`
                                : `${row.row} × ${col}\nKeine Daten`;
                              return (
                                <td key={col} className="p-2 text-right tabular-nums transition-colors hover:ring-2 hover:ring-primary/40 cursor-default"
                                  style={{ background: bg, color: fg }}
                                  title={tooltip}>
                                  {fmt(value, metric)}
                                </td>
                              );
                            })}
                            <td className="p-2 text-right tabular-nums font-semibold border-l bg-muted/30"
                              title={`${row.row}\nLeads: ${rowSum} · Qual.: ${rowQ} · Won: ${rowW}`}>
                              {rowSum.toLocaleString("de-DE")}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="border-t bg-muted/30 font-semibold">
                        <td className="p-2 sticky left-0 bg-muted/30 z-10">Σ Spalte</td>
                        {data.cols.map((c, ci) => {
                          const colSum = data.cells.reduce((s, row) => s + (row.values[ci]?.raw?.leads ?? 0), 0);
                          return (
                            <td key={c} className="p-2 text-right tabular-nums">{colSum.toLocaleString("de-DE")}</td>
                          );
                        })}
                        <td className="p-2 text-right tabular-nums border-l">
                          {data.cells.reduce((s, row) => s + row.values.reduce((a, v) => a + (v.raw?.leads ?? 0), 0), 0).toLocaleString("de-DE")}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Legende mit Skala */}
                <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span>0</span>
                    <div className="h-3 w-32 rounded-sm" style={{ background: "linear-gradient(to right, color-mix(in oklch, hsl(var(--primary)) 0%, transparent), color-mix(in oklch, hsl(var(--primary)) 75%, transparent))" }} />
                    <span className="tabular-nums">{fmt(data.max, metric)}</span>
                  </div>
                  <span className="text-muted-foreground">Hover: Detail · Σ-Spalten beziehen sich immer auf Leads · Spalten Top 12 nach Lead-Volumen.</span>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
