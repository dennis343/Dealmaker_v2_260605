// Kampagnen-Reporting — per-campaign conversion + CSV export + range filter + daily attempts sparkline.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { CALL_OUTCOMES, type OutcomeKey } from "./CallOutcomePicker";
import { downloadCSV } from "@/lib/csv";
import { Download } from "lucide-react";
import { BestTimeHeatmap } from "./BestTimeHeatmap";

type Row = {
  id: string;
  status: string | null;
  outcome: OutcomeKey | null;
  attempts: number | null;
  campaign_id: string;
  last_attempt_at: string | null;
  added_at: string;
};

type Campaign = { id: string; name: string; status: string; created_at: string };

type RangeKey = "7" | "30" | "90" | "all";
const RANGES: { key: RangeKey; label: string; days: number | null }[] = [
  { key: "7", label: "7 Tage", days: 7 },
  { key: "30", label: "30 Tage", days: 30 },
  { key: "90", label: "90 Tage", days: 90 },
  { key: "all", label: "Alle", days: null },
];

export function ReportingTab() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const [range, setRange] = useState<RangeKey>("30");

  const { data: campaigns } = useQuery({
    queryKey: ["outreach-campaigns-report", orgId],
    enabled: !!orgId,
    queryFn: async () =>
      ((await supabase.from("outreach_campaigns")
        .select("id,name,status,created_at")
        .eq("organization_id", orgId!)
        .order("created_at", { ascending: false })).data ?? []) as Campaign[],
  });

  const ids = (campaigns ?? []).map(c => c.id);

  const { data: contacts } = useQuery({
    queryKey: ["outreach-contacts-report", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () =>
      ((await supabase.from("outreach_campaign_contacts")
        .select("id,status,outcome,attempts,campaign_id,last_attempt_at,added_at")
        .in("campaign_id", ids)).data ?? []) as Row[],
  });

  const cutoff = useMemo(() => {
    const days = RANGES.find(r => r.key === range)?.days;
    if (!days) return null;
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d;
  }, [range]);

  const filtered = useMemo(() => {
    if (!cutoff) return contacts ?? [];
    return (contacts ?? []).filter(r => {
      const ts = r.last_attempt_at ?? r.added_at;
      return ts && new Date(ts) >= cutoff;
    });
  }, [contacts, cutoff]);

  const byCampaign = new Map<string, Row[]>();
  for (const r of filtered) {
    const arr = byCampaign.get(r.campaign_id) ?? [];
    arr.push(r);
    byCampaign.set(r.campaign_id, arr);
  }

  const reachedKeys = new Set(CALL_OUTCOMES.filter(o => o.reached).map(o => o.key));

  function statsFor(rows: Row[]) {
    const total = rows.length;
    const reached = rows.filter(r => r.outcome && reachedKeys.has(r.outcome as OutcomeKey)).length;
    const termin = rows.filter(r => r.outcome === "termin_gebucht").length;
    const uebergabe = rows.filter(r => r.outcome === "qualifiziert_uebergabe").length;
    const done = rows.filter(r => r.status === "done").length;
    const open = rows.filter(r => r.status === "pending" || r.status === "reached").length;
    const attempts = rows.reduce((a, r) => a + (r.attempts ?? 0), 0);
    return { total, reached, termin, uebergabe, done, open, attempts };
  }

  function dailySeries(rows: Row[], days: number) {
    const buckets = new Map<string, number>();
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      buckets.set(d.toISOString().slice(0, 10), 0);
    }
    for (const r of rows) {
      if (!r.last_attempt_at) continue;
      const k = r.last_attempt_at.slice(0, 10);
      if (buckets.has(k)) buckets.set(k, (buckets.get(k) ?? 0) + (r.attempts ?? 1));
    }
    return Array.from(buckets.entries());
  }

  function exportAll() {
    const header = ["Kampagne","Status","Erstellt","Kontakte","Erreicht","Erreichbarkeit %","Termine","Übergaben","Conversion %","Versuche gesamt"];
    const rows: (string | number)[][] = [header];
    for (const c of campaigns ?? []) {
      const s = statsFor(byCampaign.get(c.id) ?? []);
      rows.push([
        c.name, c.status, new Date(c.created_at).toLocaleDateString("de-DE"),
        s.total, s.reached,
        s.total ? Math.round((s.reached / s.total) * 100) : 0,
        s.termin, s.uebergabe,
        s.total ? Math.round(((s.termin + s.uebergabe) / s.total) * 100) : 0,
        s.attempts,
      ]);
    }
    downloadCSV(`outreach-reporting-${range}-${new Date().toISOString().slice(0,10)}.csv`, rows);
  }

  function exportContacts(campaignId: string, name: string) {
    const rows: (string | number)[][] = [["Deal-ID","Status","Outcome","Versuche","Letzter Versuch"]];
    for (const r of byCampaign.get(campaignId) ?? []) {
      rows.push([r.id, r.status ?? "", r.outcome ?? "", r.attempts ?? 0, r.last_attempt_at ?? ""]);
    }
    downloadCSV(`outreach-${name.replace(/[^a-z0-9]+/gi,"-").toLowerCase()}.csv`, rows);
  }

  if (!campaigns?.length) {
    return <Card className="p-6 text-sm text-muted-foreground">Noch keine Kampagnen vorhanden.</Card>;
  }

  const sparkDays = range === "7" ? 7 : range === "90" ? 30 : 30;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-md border p-0.5">
          {RANGES.map(r => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`px-3 py-1 text-xs rounded ${range === r.key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={exportAll}>
          <Download className="h-4 w-4 mr-2" /> Gesamt-CSV
        </Button>
      </div>
      <BestTimeHeatmap />
      <div className="space-y-3">

        {campaigns.map(c => {
          const rows = byCampaign.get(c.id) ?? [];
          const s = statsFor(rows);
          const reachPct = s.total ? Math.round((s.reached / s.total) * 100) : 0;
          const convPct = s.total ? Math.round(((s.termin + s.uebergabe) / s.total) * 100) : 0;
          const series = dailySeries(rows, sparkDays);
          const peak = Math.max(1, ...series.map(([, v]) => v));
          return (
            <Card key={c.id} className="p-4">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <div className="font-medium flex items-center gap-2">
                    {c.name}
                    <Badge variant={c.status === "active" ? "default" : "secondary"} className="text-xs">{c.status}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">erstellt {new Date(c.created_at).toLocaleDateString("de-DE")}</div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => exportContacts(c.id, c.name)}>
                  <Download className="h-3.5 w-3.5 mr-1" /> CSV
                </Button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 text-sm mb-3">
                <Stat label="Kontakte" value={s.total} />
                <Stat label="Offen" value={s.open} />
                <Stat label="Erreicht" value={`${s.reached} (${reachPct}%)`} />
                <Stat label="Termine" value={s.termin} tone="good" />
                <Stat label="Übergaben" value={s.uebergabe} tone="good" />
                <Stat label="Conversion" value={`${convPct}%`} tone={convPct >= 10 ? "good" : "neutral"} />
              </div>
              <div>
                <div className="text-xs text-muted-foreground mb-1">Versuche letzte {sparkDays} Tage (Peak {peak})</div>
                <div className="flex items-end gap-0.5 h-12">
                  {series.map(([day, v]) => (
                    <div
                      key={day}
                      title={`${day}: ${v}`}
                      className="flex-1 bg-primary/70 rounded-sm min-h-[2px]"
                      style={{ height: `${(v / peak) * 100}%` }}
                    />
                  ))}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "neutral" }: { label: string; value: string | number; tone?: "good" | "neutral" }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-mono tabular-nums ${tone === "good" ? "text-emerald-600 dark:text-emerald-400" : ""}`}>{value}</div>
    </div>
  );
}
