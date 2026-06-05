// Vereinheitlichte Score-Anzeige: nutzt org-spezifische Bänder aus `score_scales`.
// Bei einem expliziten Wert wird das passende Band gerendert. Falls nur ein
// Legacy-Label (cold/warm/hot/critical) reinkommt, wird auf eine neutrale
// Anzeige zurückgefallen.
import { Badge } from "@/components/ui/badge";
import { ScaleBand } from "@/components/ScaleBand";

const LEGACY_LABEL: Record<string, string> = {
  cold: "Geringes Potenzial",
  warm: "Beobachten",
  hot: "Heißer Lead",
  critical: "Top-Priorität",
};

const LEGACY_STYLE: Record<string, string> = {
  cold: "bg-slate-100 text-slate-700 border-slate-200",
  warm: "bg-sky-100 text-sky-800 border-sky-200",
  hot: "bg-amber-100 text-amber-900 border-amber-200",
  critical: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

export function ScoreBadge({
  label,
  value,
  scaleKey = "lead_score",
}: {
  label?: string | null;
  value?: number | null;
  scaleKey?: string;
}) {
  // Bevorzugt: konkreter Wert + organisationsweite Bänder
  if (value != null) {
    return <ScaleBand scaleKey={scaleKey} value={value} variant="badge" />;
  }
  // Legacy-Fallback (ältere Aufrufer übergeben nur das berechnete Label)
  const key = label ?? "cold";
  return (
    <Badge variant="outline" className={`border ${LEGACY_STYLE[key] ?? LEGACY_STYLE.cold}`}>
      {LEGACY_LABEL[key] ?? key}
    </Badge>
  );
}
