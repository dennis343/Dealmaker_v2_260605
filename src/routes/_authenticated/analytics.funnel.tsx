import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getFunnel } from "@/lib/marketing-analytics.functions";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SankeyFunnel } from "@/components/analytics/SankeyFunnel";

export const Route = createFileRoute("/_authenticated/analytics/funnel")({
  component: FunnelPage,
});

function pct(a: number, b: number) {
  if (b <= 0) return "—";
  return `${((a / b) * 100).toFixed(1).replace(".", ",")}%`;
}

function FunnelPage() {
  const { attr, days } = useSearch({ from: "/_authenticated/analytics" });
  const fn = useServerFn(getFunnel);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["analytics-funnel", days, attr],
    queryFn: () => fn({ data: { days, attribution: attr } }),
  });

  const max = data?.stages?.[0]?.count ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-medium">Funnel</h2>
      </div>

      {isError && <Card><CardContent className="p-4 text-sm text-red-600">{(error as Error)?.message}</CardContent></Card>}
      {isLoading && <Skeleton className="h-64" />}

      {data && (
        <>
          <Card>
            <CardContent className="p-6 space-y-6">
              {max === 0 ? (
                <div className="text-sm text-muted-foreground py-12 text-center">Noch keine Daten — warte auf ersten Webhook-Eingang.</div>
              ) : (
                <>
                  <SankeyFunnel stages={data.stages} sourceRows={data.sourceRows} />
                  <div className="space-y-3 pt-4 border-t">
                    {data.stages.map((s, i) => {
                      const widthPct = max > 0 ? Math.max(4, (s.count / max) * 100) : 0;
                      const prevCount = i === 0 ? s.count : data.stages[i - 1].count;
                      return (
                        <div key={s.key}>
                          <div className="flex items-baseline justify-between mb-1">
                            <div className="text-sm font-medium">{s.label}</div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {s.count.toLocaleString("de-DE")}
                              {i > 0 && <> · <span className="text-foreground">{pct(s.count, prevCount)}</span> ggü. vorher · <span className="text-red-600">−{(prevCount - s.count).toLocaleString("de-DE")}</span></>}
                            </div>
                          </div>
                          <div className="h-8 rounded-md bg-muted overflow-hidden">
                            <div className="h-full bg-primary transition-all" style={{ width: `${widthPct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                    <div className="pt-2 text-xs text-muted-foreground border-t mt-4">
                      Verloren im Zeitraum: <span className="font-medium text-foreground">{data.lost.toLocaleString("de-DE")}</span> ·
                      Gesamt-Conversion Lead → Won: <span className="font-medium text-foreground">{pct(data.stages[3].count, data.stages[0].count)}</span>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="text-sm font-medium mb-3">Funnel je Quelle</div>
              {data.sourceRows.length === 0 ? (
                <div className="text-sm text-muted-foreground py-8 text-center">Keine Daten.</div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Quelle</TableHead>
                        <TableHead className="text-right">Leads</TableHead>
                        <TableHead className="text-right">Qualifiziert</TableHead>
                        <TableHead className="text-right">Termine</TableHead>
                        <TableHead className="text-right">Gewonnen</TableHead>
                        <TableHead className="text-right">Conv. L→W</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.sourceRows.map((r) => (
                        <TableRow key={r.source}>
                          <TableCell className="font-medium">{r.source}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.leads}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.qualified}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.appts}</TableCell>
                          <TableCell className="text-right tabular-nums">{r.won}</TableCell>
                          <TableCell className="text-right tabular-nums">{pct(r.won, r.leads)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
