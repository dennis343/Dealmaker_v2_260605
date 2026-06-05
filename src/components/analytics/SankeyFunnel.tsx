import { useMemo } from "react";

type Stage = { key: string; label: string; count: number };
type SourceRow = { source: string; leads: number; qualified: number; appts: number; won: number };

interface Props {
  stages: Stage[]; // [Lead, Qualified, Appt, Won]
  sourceRows: SourceRow[];
}

// Simple SVG sankey: sources -> Lead -> Qualified -> Appointment -> Won, with drop-off ribbons exiting downward.
export function SankeyFunnel({ stages, sourceRows }: Props) {
  const layout = useMemo(() => {
    const width = 960;
    const height = 420;
    const padX = 16;
    const padY = 24;
    const nodeW = 14;
    const colCount = 1 + stages.length; // sources + 4 stages
    const gap = (width - padX * 2 - nodeW * colCount) / (colCount - 1);

    const total = Math.max(1, stages[0]?.count ?? 0);
    const usable = height - padY * 2;
    const scale = (n: number) => (n / total) * usable;

    // Sources column (column 0): top-down stack of source leads
    const sources = sourceRows
      .filter((r) => r.leads > 0)
      .sort((a, b) => b.leads - a.leads);
    const sourceTotal = sources.reduce((s, r) => s + r.leads, 0);
    let yCursor = padY;
    const srcNodes = sources.map((r) => {
      const h = scale(r.leads);
      const node = { ...r, x: padX, y: yCursor, h };
      yCursor += h + 2;
      return node;
    });

    // Stage columns 1..4: each stage starts at top, height = scale(count)
    const stageNodes = stages.map((s, i) => {
      const x = padX + (i + 1) * (nodeW + gap);
      const h = scale(s.count);
      return { ...s, x, y: padY, h };
    });

    // Links sources -> Lead (column 1)
    const leadNode = stageNodes[0];
    let leadCursor = leadNode.y;
    const linksSourceToLead = srcNodes.map((sn) => {
      const h = scale(sn.leads);
      const link = {
        x0: sn.x + nodeW,
        y0: sn.y,
        h0: sn.h,
        x1: leadNode.x,
        y1: leadCursor,
        h1: h,
        label: sn.source,
        value: sn.leads,
      };
      leadCursor += h;
      return link;
    });

    // Links between stages: stage[i] -> stage[i+1] uses min(stage[i+1], stage[i]) as carried, rest is drop-off
    const stageLinks: {
      x0: number; y0: number; h0: number;
      x1: number; y1: number; h1: number;
      value: number; carried: boolean; from: string; to: string;
    }[] = [];
    for (let i = 0; i < stageNodes.length - 1; i++) {
      const a = stageNodes[i];
      const b = stageNodes[i + 1];
      const carried = Math.min(a.count, b.count);
      const lost = Math.max(0, a.count - b.count);
      const carriedH = scale(carried);
      const lostH = scale(lost);
      stageLinks.push({
        x0: a.x + nodeW,
        y0: a.y,
        h0: carriedH,
        x1: b.x,
        y1: b.y,
        h1: scale(b.count),
        value: carried,
        carried: true,
        from: a.label,
        to: b.label,
      });
      if (lostH > 0.5) {
        stageLinks.push({
          x0: a.x + nodeW,
          y0: a.y + carriedH,
          h0: lostH,
          x1: a.x + nodeW + gap * 0.6,
          y1: padY + usable + 8,
          h1: lostH,
          value: lost,
          carried: false,
          from: a.label,
          to: "Verloren",
        });
      }
    }

    return { width, height, nodeW, srcNodes, stageNodes, linksSourceToLead, stageLinks, sourceTotal };
  }, [stages, sourceRows]);

  if (!stages.length || (stages[0]?.count ?? 0) === 0) {
    return <div className="text-sm text-muted-foreground py-12 text-center">Noch keine Daten für Sankey.</div>;
  }

  const ribbon = (
    x0: number, y0: number, h0: number,
    x1: number, y1: number, h1: number,
  ) => {
    const cx = (x0 + x1) / 2;
    const top = `M${x0},${y0} C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
    const bot = `L${x1},${y1 + h1} C${cx},${y1 + h1} ${cx},${y0 + h0} ${x0},${y0 + h0} Z`;
    return top + " " + bot;
  };

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="w-full h-auto" role="img" aria-label="Sankey-Funnel">
        {/* Source -> Lead */}
        {layout.linksSourceToLead.map((l, i) => (
          <path
            key={`s2l-${i}`}
            d={ribbon(l.x0, l.y1, l.h1, l.x1, l.y1, l.h1)}
            className="fill-primary/20 hover:fill-primary/40 transition-colors"
          >
            <title>{l.label}: {l.value.toLocaleString("de-DE")} Leads</title>
          </path>
        ))}

        {/* Stage links */}
        {layout.stageLinks.map((l, i) => (
          <path
            key={`sl-${i}`}
            d={ribbon(l.x0, l.y0, l.h0, l.x1, l.y1, l.h1)}
            className={l.carried ? "fill-primary/30 hover:fill-primary/50 transition-colors" : "fill-destructive/20 hover:fill-destructive/40 transition-colors"}
          >
            <title>{l.from} → {l.to}: {l.value.toLocaleString("de-DE")}</title>
          </path>
        ))}

        {/* Source nodes */}
        {layout.srcNodes.map((n) => (
          <g key={`src-${n.source}`}>
            <rect x={n.x} y={n.y} width={layout.nodeW} height={Math.max(2, n.h)} className="fill-foreground/70" />
            <text x={n.x - 6} y={n.y + Math.max(2, n.h) / 2 + 3} textAnchor="end" className="fill-foreground text-[10px]">
              {n.source} ({n.leads})
            </text>
          </g>
        ))}

        {/* Stage nodes */}
        {layout.stageNodes.map((n) => (
          <g key={`st-${n.key}`}>
            <rect x={n.x} y={n.y} width={layout.nodeW} height={Math.max(2, n.h)} className="fill-primary" />
            <text x={n.x + layout.nodeW + 6} y={n.y - 4} className="fill-foreground text-[11px] font-medium">
              {n.label}
            </text>
            <text x={n.x + layout.nodeW + 6} y={n.y + 10} className="fill-muted-foreground text-[10px] tabular-nums">
              {n.count.toLocaleString("de-DE")}
            </text>
          </g>
        ))}
      </svg>
      <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2 pl-2">
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm bg-primary/40" /> Übergänge</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded-sm bg-destructive/30" /> Drop-off</span>
      </div>
    </div>
  );
}
