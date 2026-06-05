import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Trash2, Pencil, Plus, Download } from "lucide-react";
import { listSpend, upsertSpend, deleteSpend, getSpendCpa, bulkImportSpend } from "@/lib/marketing-analytics.functions";
import { downloadCSV } from "@/lib/csv";
import { useMarketingAnalyticsAddon } from "@/hooks/useMarketingAnalyticsAddon";

export const Route = createFileRoute("/_authenticated/analytics/costs")({
  component: CostsPage,
});

type Range = 7 | 30 | 90 | 365;
type SpendRow = {
  id: string; period: string; utm_source: string;
  utm_campaign: string | null; spend_eur: number; notes: string | null; updated_at: string;
};

function fmtEur(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(Number(n));
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function CostsPage() {
  const { days: range } = useSearch({ from: "/_authenticated/analytics" });
  const list = useServerFn(listSpend);
  const cpa = useServerFn(getSpendCpa);
  const upsert = useServerFn(upsertSpend);
  const del = useServerFn(deleteSpend);
  const bulk = useServerFn(bulkImportSpend);
  const qc = useQueryClient();
  const { data: addonState } = useMarketingAnalyticsAddon();
  const isScale = addonState?.tier === "voll";

  const spendQ = useQuery({
    queryKey: ["spend-list"],
    queryFn: () => list({ data: { months: 12 } }),
  });
  const cpaQ = useQuery({
    queryKey: ["spend-cpa", range],
    queryFn: () => cpa({ data: { days: range } }),
  });

  const [editing, setEditing] = useState<Partial<SpendRow> | null>(null);

  async function save() {
    if (!editing) return;
    if (!editing.period || !editing.utm_source || editing.spend_eur == null) {
      toast.error("Pflichtfelder fehlen"); return;
    }
    try {
      await upsert({ data: {
        id: editing.id,
        period: editing.period,
        utm_source: editing.utm_source!,
        utm_campaign: editing.utm_campaign ?? null,
        spend_eur: Number(editing.spend_eur),
        notes: editing.notes ?? null,
      }});
      toast.success("Gespeichert");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["spend-list"] });
      qc.invalidateQueries({ queryKey: ["spend-cpa"] });
    } catch (e: any) { toast.error(e?.message ?? "Fehler"); }
  }

  async function remove(id: string) {
    if (!confirm("Eintrag löschen?")) return;
    try {
      await del({ data: { id } });
      toast.success("Gelöscht");
      qc.invalidateQueries({ queryKey: ["spend-list"] });
      qc.invalidateQueries({ queryKey: ["spend-cpa"] });
    } catch (e: any) { toast.error(e?.message ?? "Fehler"); }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>CPA pro Quelle</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">Manuelle Ad-Spend ÷ Leads/Qualifizierte/Won im Zeitraum.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-8 px-2 gap-1"
              disabled={!cpaQ.data || (cpaQ.data?.rows ?? []).length === 0}
              onClick={() => {
                const r = cpaQ.data; if (!r) return;
                downloadCSV(`marketing-cpa_${range}d.csv`, [
                  ["Quelle", "Spend EUR", "Leads", "Qualifiziert", "Won", "CPL", "CPQ", "CPW"],
                  ...r.rows.map(x => [x.source, x.spendEur ?? "", x.leads, x.qualified, x.won, x.cpl ?? "", x.cpq ?? "", x.cpw ?? ""]),
                  ["Gesamt", r.totalSpend ?? 0, "", "", "", "", "", ""],
                ]);
              }}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">Zeitraum: {range === 365 ? "12 M" : `${range} T`}</span>
          </div>
        </CardHeader>
        <CardContent>
          {cpaQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Lade …</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left py-2">Quelle</th>
                    <th className="text-right">Spend</th>
                    <th className="text-right">Leads</th>
                    <th className="text-right">Qual.</th>
                    <th className="text-right">Won</th>
                    <th className="text-right">CPL</th>
                    <th className="text-right">CPQ</th>
                    <th className="text-right">CPW</th>
                  </tr>
                </thead>
                <tbody>
                  {(cpaQ.data?.rows ?? []).map((r) => (
                    <tr key={r.source} className="border-b last:border-0">
                      <td className="py-2 font-medium">{r.source}</td>
                      <td className="text-right tabular-nums">{fmtEur(r.spendEur)}</td>
                      <td className="text-right tabular-nums">{r.leads}</td>
                      <td className="text-right tabular-nums">{r.qualified}</td>
                      <td className="text-right tabular-nums">{r.won}</td>
                      <td className="text-right tabular-nums">{fmtEur(r.cpl)}</td>
                      <td className="text-right tabular-nums">{fmtEur(r.cpq)}</td>
                      <td className="text-right tabular-nums">{fmtEur(r.cpw)}</td>
                    </tr>
                  ))}
                  {(cpaQ.data?.rows ?? []).length === 0 && (
                    <tr><td colSpan={8} className="py-6 text-center text-muted-foreground">Keine Daten im Zeitraum.</td></tr>
                  )}
                </tbody>
                {(cpaQ.data?.rows ?? []).length > 0 && (
                  <tfoot>
                    <tr className="font-semibold">
                      <td className="py-2">Gesamt</td>
                      <td className="text-right tabular-nums">{fmtEur(cpaQ.data?.totalSpend ?? 0)}</td>
                      <td colSpan={6} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
          <div>
            <CardTitle>Manuelle Ad-Spend</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">Monatliche Kosten je utm_source / utm_campaign.</p>
          </div>
          <div className="flex items-center gap-2">
            {isScale && (
              <label className="inline-flex">
                <input type="file" accept=".csv,text/csv" className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]; e.currentTarget.value = "";
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
                      if (lines.length < 2) { toast.error("CSV leer"); return; }
                      const header = lines[0].split(/[,;\t]/).map(h => h.trim().toLowerCase());
                      const idx = (n: string) => header.indexOf(n);
                      const iP = idx("period"), iS = idx("utm_source"), iC = idx("utm_campaign"), iA = idx("spend_eur"), iN = idx("notes");
                      if (iP < 0 || iS < 0 || iA < 0) { toast.error("Pflichtspalten: period, utm_source, spend_eur"); return; }
                      const rows = lines.slice(1).map(l => {
                        const c = l.split(/[,;\t]/).map(x => x.trim().replace(/^"|"$/g, ""));
                        return {
                          period: c[iP],
                          utm_source: c[iS],
                          utm_campaign: iC >= 0 ? (c[iC] || null) : null,
                          spend_eur: Number(String(c[iA]).replace(",", ".")) || 0,
                          notes: iN >= 0 ? (c[iN] || null) : null,
                        };
                      }).filter(r => /^\d{4}-\d{2}$/.test(r.period) && r.utm_source);
                      if (rows.length === 0) { toast.error("Keine gültigen Zeilen erkannt."); return; }
                      const replace = confirm(`${rows.length} Zeilen importieren.\n\nOK = Periode(n) ersetzen (vorhandene Einträge dieser Monate werden überschrieben)\nAbbrechen = nur Upsert (vorhandene zusammenführen)`);
                      const res = await bulk({ data: { rows, mode: replace ? "replace_period" : "upsert" } });
                      toast.success(`Import: ${res.inserted} neu, ${res.updated} aktualisiert${res.deleted ? `, ${res.deleted} ersetzt` : ""}.`);
                      qc.invalidateQueries({ queryKey: ["spend-list"] });
                      qc.invalidateQueries({ queryKey: ["spend-cpa"] });
                    } catch (err: any) { toast.error(err?.message ?? "Import fehlgeschlagen"); }
                  }} />
                <span className="inline-flex items-center gap-1 h-9 px-3 rounded-md border bg-background text-sm cursor-pointer hover:bg-muted">
                  <Download className="h-4 w-4 rotate-180" /> CSV-Bulk-Import
                </span>
              </label>
            )}
            <Button size="sm" onClick={() => setEditing({ period: currentMonth(), utm_source: "", spend_eur: 0 })}>
              <Plus className="h-4 w-4 mr-1" /> Neuer Eintrag
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {editing && (
            <div className="mb-4 rounded-lg border bg-muted/30 p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <Label>Periode (YYYY-MM)</Label>
                  <Input value={editing.period ?? ""} onChange={e => setEditing({ ...editing, period: e.target.value })} placeholder="2026-05" />
                </div>
                <div>
                  <Label>utm_source</Label>
                  <Input value={editing.utm_source ?? ""} onChange={e => setEditing({ ...editing, utm_source: e.target.value })} placeholder="facebook" />
                </div>
                <div>
                  <Label>utm_campaign (optional)</Label>
                  <Input value={editing.utm_campaign ?? ""} onChange={e => setEditing({ ...editing, utm_campaign: e.target.value })} placeholder="brand-q2" />
                </div>
                <div>
                  <Label>Spend (EUR)</Label>
                  <Input type="number" step="0.01" min="0" value={editing.spend_eur ?? 0} onChange={e => setEditing({ ...editing, spend_eur: Number(e.target.value) })} />
                </div>
              </div>
              <div>
                <Label>Notiz</Label>
                <Textarea value={editing.notes ?? ""} onChange={e => setEditing({ ...editing, notes: e.target.value })} rows={2} />
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={save}>Speichern</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Abbrechen</Button>
              </div>
            </div>
          )}
          {spendQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Lade …</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left py-2">Periode</th>
                    <th className="text-left">Source</th>
                    <th className="text-left">Campaign</th>
                    <th className="text-right">Spend</th>
                    <th className="text-left">Notiz</th>
                    <th className="w-20"></th>
                  </tr>
                </thead>
                <tbody>
                  {(spendQ.data?.rows ?? []).map((r: SpendRow) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="py-2 tabular-nums">{r.period}</td>
                      <td>{r.utm_source}</td>
                      <td className="text-muted-foreground">{r.utm_campaign ?? "—"}</td>
                      <td className="text-right tabular-nums">{fmtEur(r.spend_eur)}</td>
                      <td className="text-muted-foreground truncate max-w-xs">{r.notes ?? ""}</td>
                      <td className="text-right">
                        <Button size="icon" variant="ghost" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></Button>
                      </td>
                    </tr>
                  ))}
                  {(spendQ.data?.rows ?? []).length === 0 && (
                    <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">Noch keine Einträge.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
