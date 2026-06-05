// Wiederverwendbare Anzeige einer Skala mit Bezugsrahmen.
// Verwendet die org-spezifische Konfiguration aus `score_scales` (siehe /admin/scales).

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { findBand, TONE_STYLES, useScoreScale, type ScoreScale } from "@/lib/score-scales";

type Props = {
  scaleKey: string;
  value: number | null | undefined;
  /** "badge" = nur farbiges Pill mit Bandlabel, "value" = Zahl + Pill, "bar" = Mini-Verlaufsbalken */
  variant?: "badge" | "value" | "bar";
  /** Eigene Anzeige für die Zahl (z. B. "+12 €") — sonst wird value mit Einheit gerendert */
  formatValue?: (v: number, scale: ScoreScale) => string;
  className?: string;
  showUnit?: boolean;
};

export function ScaleBand({ scaleKey, value, variant = "value", formatValue, className, showUnit = true }: Props) {
  const { data: scale } = useScoreScale(scaleKey);
  const band = findBand(scale, value);

  // Während Skala lädt oder kein Wert vorliegt
  if (value == null) {
    return <span className={cn("text-xs text-muted-foreground", className)}>—</span>;
  }
  if (!scale || !band) {
    // Rohwert falls Skala (noch) nicht konfiguriert ist
    return <span className={cn("font-mono text-sm", className)}>{Number(value).toLocaleString("de-DE")}</span>;
  }

  const tone = TONE_STYLES[band.tone];
  const numeric = Number(value);
  const valueText = formatValue
    ? formatValue(numeric, scale)
    : `${numeric > 0 && scale.min_value < 0 ? "+" : ""}${numeric.toLocaleString("de-DE")}${showUnit && scale.unit ? ` ${scale.unit}` : ""}`;

  const tooltipContent = (
    <div className="space-y-1.5 text-xs max-w-[240px]">
      <div className="font-semibold">{scale.label}: {valueText}</div>
      <div className="text-muted-foreground">{band.label}</div>
      {scale.description && <div className="text-muted-foreground">{scale.description}</div>}
      <div className="pt-1.5 border-t border-border/40 space-y-1">
        <div className="text-muted-foreground text-[10px] uppercase tracking-wide">Bezugsrahmen</div>
        {scale.bands.map((b) => {
          const t = TONE_STYLES[b.tone];
          const active = b.key === band.key;
          return (
            <div key={b.key} className={cn("flex items-center gap-2", !active && "opacity-60")}>
              <span className={cn("w-2 h-2 rounded-full", t.dot)} />
              <span className="flex-1">{b.label}</span>
              <span className="font-mono text-muted-foreground">
                {b.min === b.max ? b.min : `${b.min}–${b.max}`}{scale.unit ? ` ${scale.unit}` : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  if (variant === "bar") {
    const range = scale.max_value - scale.min_value || 1;
    const pct = Math.max(0, Math.min(100, ((numeric - scale.min_value) / range) * 100));
    return (
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className={cn("flex items-center gap-2 min-w-[120px]", className)}>
              <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <div className={cn("h-full rounded-full transition-all", tone.bar)} style={{ width: `${pct}%` }} />
              </div>
              <span className={cn("text-xs font-mono tabular-nums", tone.text)}>{valueText}</span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="top">{tooltipContent}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn("inline-flex items-center gap-1.5", className)}>
            {variant === "value" && (
              <span className="font-mono tabular-nums text-sm">{valueText}</span>
            )}
            <Badge variant="outline" className={cn("font-medium border", tone.badge)}>
              {band.label}
            </Badge>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{tooltipContent}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
