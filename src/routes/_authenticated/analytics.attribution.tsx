import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Layers } from "lucide-react";
import { getAttributionBreakdown } from "@/lib/marketing-analytics.functions";
import { downloadCSV } from "@/lib/csv";

type Model = "first" | "last" | "linear" | "time_decay";
type Dimension = "source" | "campaign";

const MODELS: { id: Model; label: string; help: string }[] = [
  { id: "first", label: "First-Touch", help: "Erster Kontaktpunkt erhält 100 % des Wertes." },
  { id: "last", label: "Last-Touch", help: "Letzter Kontaktpunkt erhält 100 % des Wertes." },
  { id: "linear", label: "Linear", help: "Wert wird gleichmäßig auf alle Touchpoints verteilt." },
  { id: "time_decay", label: "Time-Decay", help: "Jüngere Touchpoints erhalten exponentiell mehr Gewicht (7-Tage-Halbwertszeit)." },
];

export const Route = createFileRoute("/_authenticated/analytics/attribution")({
  component: AttributionPage,
});

function AttributionPage() {
  const { days } = useSearch({ from: "/_authenticated/analytics" });
  const [model, setModel] = useState<Model>("linear");
  const [dimension, setDimension] = useState<Dimension>("source");
  const fn = useServerFn(getAttributionBreakdown);
  const { data, isLoading } = useQuery({
    queryKey: ["attribution", days, model, dimension],
    queryFn: () => fn({ data: { days, model, dimension } }),
  });

  const rows = data?.rows ?? [];
  const totalConv = data?.totalConversions ?? 0;
  const totalVal = data?.totalValue ?? 0;
  const help = MODELS.find(m => m.id === model)?.help ?? "";

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg flex items-center gap-2"><Layers className="h-4 w-4" /> Attributions-Modelle</h2>
            <p className="text-xs text-muted-foreground mt-1">{help}</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Modell</div>
              <div className="inline-flex rounded-md border bg-background p-0.5">
                {MODELS.map(m => (
                  <Button key={m.id} size="sm" variant={model === m.id ? "default" : "ghost"}
                    className="h-7 px-3 text-xs" onClick={() => setModel(m.id)}>{m.label}</Button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Dimension</div>
              <div className="inline-flex rounded-md border bg-background p-0.5">
                <Button size="sm" variant={dimension === "source" ? "default" : "ghost"}
                  className="h-7 px-3 text-xs" onClick={() => setDimension("source")}>Quelle</Button>
                <Button size="sm" variant={dimension === "campaign" ? "default" : "ghost"}
                  className="h-7 px-3 text-xs" onClick={() => setDimension("campaign")}>Kampagne</Button>
              </div>
            </div>
            <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => {
              const header: (string | number)[] = [dimension, "conversions", "value_eur"];
              const body = rows.map(r => [r.key, r.conversions, r.value]);
              downloadCSV(`attribution_${model}_${dimension}_${days}d.csv`, [header, ...body]);
            }}>CSV-Export</Button>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Lade Attribution …
          </div>
        )}
        {!isLoading && rows.length === 0 && (
          <p className="text-sm text-muted-foreground py-6 text-center">Keine Touchpoint-Daten im gewählten Zeitraum.</p>
        )}
        {!isLoading && rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-4">{dimension === "source" ? "Quelle" : "Kampagne"}</th>
                  <th className="py-2 pr-4 text-right">Attribuierte Conversions</th>
                  <th className="py-2 pr-4 text-right">Anteil</th>
                  <th className="py-2 pr-4 text-right">Attribuierter Wert (€)</th>
                  <th className="py-2 pr-4">Verteilung</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const share = totalConv > 0 ? r.conversions / totalConv : 0;
                  return (
                    <tr key={r.key} className="border-b last:border-b-0">
                      <td className="py-2 pr-4 font-medium">{r.key || "—"}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{r.conversions.toFixed(2)}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{(share * 100).toFixed(1)} %</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{r.value.toLocaleString("de-DE", { maximumFractionDigits: 0 })}</td>
                      <td className="py-2 pr-4 w-48">
                        <div className="h-2 rounded bg-muted overflow-hidden">
                          <div className="h-full bg-primary" style={{ width: `${(share * 100).toFixed(1)}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="text-xs text-muted-foreground">
                  <td className="py-2 pr-4 font-semibold">Gesamt</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{totalConv.toFixed(2)}</td>
                  <td />
                  <td className="py-2 pr-4 text-right tabular-nums">{totalVal.toLocaleString("de-DE", { maximumFractionDigits: 0 })} €</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      <p className="text-[11px] text-muted-foreground">
        Hinweis: Attribuierte Conversions sind anteilige Werte und können daher Nachkommastellen enthalten. Der monetäre Wert basiert auf <code>deals.debt_amount</code> gewonnener Cases im Zeitraum.
      </p>
    </div>
  );
}
