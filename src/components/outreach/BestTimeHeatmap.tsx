// Best-Time-Heatmap — visualisiert erfolgreiche Erreichungen aus outreach_lead_call_times.
// Zeigt Wochentag (Mo–So) × Stunde (0–23) als 7×24-Raster.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

const DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
// Postgres EXTRACT(DOW): 0=So, 1=Mo … 6=Sa  → wir mappen auf Mo-Index 0
const dowToIdx = (d: number) => (d === 0 ? 6 : d - 1);

export function BestTimeHeatmap() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;

  const { data, isLoading } = useQuery({
    queryKey: ["best-time-heatmap", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const since = new Date();
      since.setDate(since.getDate() - 90);
      const { data } = await supabase
        .from("outreach_lead_call_times")
        .select("weekday,hour")
        .eq("organization_id", orgId!)
        .gte("reached_at", since.toISOString());
      return data ?? [];
    },
  });

  const grid = useMemo(() => {
    const g: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const r of data ?? []) {
      const di = dowToIdx(Number(r.weekday));
      const h = Math.min(23, Math.max(0, Number(r.hour)));
      g[di][h]++;
    }
    return g;
  }, [data]);

  const peak = useMemo(() => Math.max(1, ...grid.flat()), [grid]);
  const total = useMemo(() => grid.flat().reduce((a, b) => a + b, 0), [grid]);

  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between mb-3">
        <div>
          <h3 className="font-medium">Beste Anrufzeiten</h3>
          <p className="text-xs text-muted-foreground">
            Wann werden Leads tatsächlich erreicht? Diese Heatmap zählt erfolgreiche Erstkontakte
            der letzten 90 Tage nach Wochentag und Stunde — dunklere Felder = höhere Trefferquote.
            Nutze sie, um Anruf-Slots und Kampagnen-Zeitfenster (Kampagnen-Einstellungen → „Bestzeit")
            datenbasiert zu legen. Aktuell ausgewertet: {total} Erreichungen.
          </p>
        </div>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <span>weniger</span>
          {[0.15, 0.35, 0.6, 0.85].map((o) => (
            <div key={o} className="h-3 w-3 rounded-sm bg-primary" style={{ opacity: o }} />
          ))}
          <span>mehr</span>
        </div>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground py-6 text-center">Laden…</div>
      ) : total === 0 ? (
        <div className="text-sm text-muted-foreground py-6 text-center">
          Noch keine Erreichungen aufgezeichnet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="inline-grid gap-0.5" style={{ gridTemplateColumns: "auto repeat(24, minmax(14px, 1fr))" }}>
            <div />
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="text-[9px] text-muted-foreground text-center">
                {h % 3 === 0 ? h : ""}
              </div>
            ))}
            {DAYS.map((d, di) => (
              <Row key={d} day={d} di={di} grid={grid} peak={peak} />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

function Row({ day, di, grid, peak }: { day: string; di: number; grid: number[][]; peak: number }) {
  return (
    <>
      <div className="text-[10px] text-muted-foreground pr-1 self-center">{day}</div>
      {grid[di].map((v, h) => (
        <div
          key={h}
          title={`${day} ${h}:00 — ${v} Erreichungen`}
          className="h-4 rounded-sm bg-primary"
          style={{ opacity: v === 0 ? 0.05 : 0.15 + (v / peak) * 0.8 }}
        />
      ))}
    </>
  );
}
