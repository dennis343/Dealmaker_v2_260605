import { useMemo } from "react";

interface KeywordCloudProps {
  keywords: { term: string; count: number }[];
}

export function KeywordCloud({ keywords }: KeywordCloudProps) {
  const items = useMemo(() => {
    if (!keywords.length) return [];
    const max = Math.max(...keywords.map(k => k.count));
    const min = Math.min(...keywords.map(k => k.count));
    return keywords.map(k => {
      const t = max === min ? 1 : (k.count - min) / (max - min);
      const fontSize = 11 + Math.round(t * 22);
      const opacity = 0.55 + t * 0.45;
      return { ...k, fontSize, opacity };
    });
  }, [keywords]);

  if (!keywords.length) {
    return <div className="text-sm text-muted-foreground py-8 text-center">Noch keine Keywords/UTM-Terms erfasst.</div>;
  }
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2 leading-tight">
      {items.map(k => (
        <span
          key={k.term}
          title={`${k.term}: ${k.count}`}
          className="font-medium text-foreground hover:text-primary transition-colors cursor-default"
          style={{ fontSize: `${k.fontSize}px`, opacity: k.opacity }}
        >
          {k.term}
        </span>
      ))}
    </div>
  );
}

interface HourHeatmapProps {
  cells: { dow: number; hour: number; count: number }[];
}

const DOW_LABELS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

export function HourHeatmap({ cells }: HourHeatmapProps) {
  const max = Math.max(1, ...cells.map(c => c.count));
  const total = cells.reduce((s, c) => s + c.count, 0);

  if (total === 0) {
    return <div className="text-sm text-muted-foreground py-8 text-center">Noch keine Lead-Eingänge im Zeitraum.</div>;
  }

  // Reorder to Mo-So for German convention
  const dowOrder = [1, 2, 3, 4, 5, 6, 0];

  return (
    <div className="overflow-x-auto">
      <div className="inline-grid" style={{ gridTemplateColumns: `auto repeat(24, minmax(14px, 1fr))`, gap: "2px" }}>
        <div />
        {Array.from({ length: 24 }).map((_, h) => (
          <div key={h} className="text-[9px] text-muted-foreground text-center">
            {h % 3 === 0 ? h : ""}
          </div>
        ))}
        {dowOrder.map(dow => (
          <FragmentRow key={dow} dow={dow} cells={cells} max={max} />
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <span>0</span>
        <div className="h-3 w-32 rounded-sm" style={{ background: "linear-gradient(to right, color-mix(in oklch, hsl(var(--primary)) 5%, transparent), hsl(var(--primary)))" }} />
        <span className="tabular-nums">{max} Leads/Stunde</span>
      </div>
    </div>
  );
}

function FragmentRow({ dow, cells, max }: { dow: number; cells: { dow: number; hour: number; count: number }[]; max: number }) {
  return (
    <>
      <div className="text-[10px] text-muted-foreground pr-1 self-center">{DOW_LABELS[dow]}</div>
      {Array.from({ length: 24 }).map((_, h) => {
        const c = cells.find(x => x.dow === dow && x.hour === h)?.count ?? 0;
        const intensity = c / max;
        const bg = c === 0
          ? "hsl(var(--muted))"
          : `color-mix(in oklch, hsl(var(--primary)) ${Math.round(8 + intensity * 85)}%, transparent)`;
        return (
          <div
            key={h}
            className="aspect-square rounded-sm"
            style={{ background: bg, minHeight: "14px" }}
            title={`${DOW_LABELS[dow]} ${String(h).padStart(2, "0")}:00 — ${c} Lead${c === 1 ? "" : "s"}`}
          />
        );
      })}
    </>
  );
}

interface ScoreHistogramProps {
  bins: { bin: string; from: number; to: number; count: number }[];
  scoredLeads: number;
  totalLeads: number;
}

export function ScoreHistogram({ bins, scoredLeads, totalLeads }: ScoreHistogramProps) {
  const max = Math.max(1, ...bins.map(b => b.count));
  const heat = (from: number) => {
    // farblich gestuft: niedrig=muted, hoch=primary
    const t = from / 90;
    return `color-mix(in oklch, hsl(var(--primary)) ${Math.round(20 + t * 70)}%, transparent)`;
  };
  if (scoredLeads === 0) {
    return <div className="text-sm text-muted-foreground py-8 text-center">Noch keine Lead-Scores berechnet.</div>;
  }
  return (
    <div>
      <div className="flex items-end gap-1 h-32">
        {bins.map(b => {
          const h = (b.count / max) * 100;
          return (
            <div key={b.bin} className="flex-1 flex flex-col items-center justify-end gap-1" title={`Score ${b.bin}: ${b.count} Leads`}>
              <div className="text-[9px] text-muted-foreground tabular-nums">{b.count > 0 ? b.count : ""}</div>
              <div className="w-full rounded-t-sm transition-all" style={{ height: `${Math.max(2, h)}%`, background: heat(b.from) }} />
            </div>
          );
        })}
      </div>
      <div className="flex gap-1 mt-1">
        {bins.map(b => (
          <div key={b.bin} className="flex-1 text-center text-[9px] text-muted-foreground tabular-nums">{b.from}</div>
        ))}
      </div>
      <div className="mt-2 text-xs text-muted-foreground">
        {scoredLeads} von {totalLeads} Leads bewertet ({totalLeads > 0 ? Math.round((scoredLeads / totalLeads) * 100) : 0}%).
      </div>
    </div>
  );
}
