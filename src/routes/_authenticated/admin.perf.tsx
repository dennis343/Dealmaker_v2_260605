import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Activity, RotateCcw } from "lucide-react";
import { getPerfSnapshot, clearPerfSamples } from "@/lib/perf-monitor";

export const Route = createFileRoute("/_authenticated/admin/perf")({ component: PerfPage });

function PerfPage() {
  const [, setTick] = useState(0);
  const [rows, setRows] = useState(() => getPerfSnapshot());

  useEffect(() => {
    const id = window.setInterval(() => {
      setRows(getPerfSnapshot());
      setTick(t => t + 1);
    }, 1500);
    return () => window.clearInterval(id);
  }, []);

  const total = rows.reduce((s, r) => s + r.samples, 0);
  const avg = total ? Math.round((rows.reduce((s, r) => s + r.avgMs * r.samples, 0) / total) * 100) / 100 : 0;
  const labelTotal = rows.reduce((s, r) => s + r.labelCompute, 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-xl flex items-center gap-2"><Activity className="h-5 w-5 text-primary" /> Performance-Monitor</h2>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Lokale Diagnose-Sicht: misst Render-Zeiten der Admin- und Analytics-Layouts sowie wie oft die
          Label/Beschreibungs-Berechnung pro Seite läuft. Die Werte werden im Speicher gehalten und
          beim Neuladen zurückgesetzt – keine personenbezogenen Daten werden gesendet.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Kpi label="Stichproben" value={String(total)} />
        <Kpi label="Ø Render-Zeit" value={`${avg} ms`} />
        <Kpi label="Beobachtete Seiten" value={String(rows.length)} />
        <Kpi label="Label-Berechnungen" value={String(labelTotal)} />
      </div>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">Pro Seite</h3>
          <Button size="sm" variant="ghost" onClick={() => { clearPerfSamples(); setRows(getPerfSnapshot()); }}>
            <RotateCcw className="h-3.5 w-3.5 mr-1" /> Zurücksetzen
          </Button>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Noch keine Messwerte. Wechsle in einen Admin- oder Analytics-Bereich.</p>
        ) : (
          <>
            {/* Mobile: card list */}
            <div className="sm:hidden space-y-2">
              {rows.map(r => (
                <div key={r.path} className="rounded-md border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-mono text-[11px] break-all">{r.path}</div>
                    <Badge variant="outline" className="text-[10px] shrink-0">{r.surface}</Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-2 text-[11px]">
                    <Stat label="N" value={r.samples} />
                    <Stat label="Ø ms" value={r.avgMs} />
                    <Stat label="p95 ms" value={r.p95Ms} />
                    <Stat label="Letzt. ms" value={r.lastMs} />
                    <Stat label="Labels" value={r.labelCompute} />
                  </div>
                </div>
              ))}
            </div>
            {/* Desktop: table */}
            <div className="hidden sm:block overflow-x-auto -mx-4 sm:mx-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground border-b">
                    <th className="px-3 py-2">Seite</th>
                    <th className="px-3 py-2">Bereich</th>
                    <th className="px-3 py-2 text-right">N</th>
                    <th className="px-3 py-2 text-right">Ø ms</th>
                    <th className="px-3 py-2 text-right">p95 ms</th>
                    <th className="px-3 py-2 text-right">Letztes ms</th>
                    <th className="px-3 py-2 text-right">Label-Berechnungen</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.path} className="border-b last:border-0">
                      <td className="px-3 py-2 font-mono text-xs">{r.path}</td>
                      <td className="px-3 py-2"><Badge variant="outline" className="text-[10px]">{r.surface}</Badge></td>
                      <td className="px-3 py-2 text-right">{r.samples}</td>
                      <td className="px-3 py-2 text-right">{r.avgMs}</td>
                      <td className="px-3 py-2 text-right">{r.p95Ms}</td>
                      <td className="px-3 py-2 text-right">{r.lastMs}</td>
                      <td className="px-3 py-2 text-right">{r.labelCompute}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <p className="text-xs text-muted-foreground mt-3">
          Idealwerte: Label-Berechnungen pro Seitenwechsel sollten genau eins erhöhen (memoiziert).
          Render-Zeiten unter 30 ms gelten als unauffällig.
        </p>
      </Card>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold mt-0.5">{value}</div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded bg-muted/40 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-xs font-semibold tabular-nums">{value}</div>
    </div>
  );
}
