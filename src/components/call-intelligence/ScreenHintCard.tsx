// Bildschirm-Analyse-Hinweis im Live Coach. Erscheint, wenn die KI auf dem
// geteilten Bildschirm relevanten Inhalt erkennt (Preistabelle, Dokument,
// Konkurrenzangebot etc.) und einen passenden Coaching-Tipp liefert.
import { useEffect, useState } from "react";
import { Monitor, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export type ScreenHint = {
  content_type: string;
  content_summary: string | null;
  coaching_hint: string | null;
  urgency?: "low" | "medium" | "high";
  at?: string;
};

const TYPE_LABELS: Record<string, string> = {
  pricing_table: "Preistabelle",
  document: "Dokument",
  presentation: "Präsentation",
  competitor: "Konkurrenzangebot",
  debt_overview: "Schuldenaufstellung",
  process_chart: "Prozessübersicht",
  email: "E-Mail",
  other: "Bildschirminhalt",
};

export function ScreenHintCard({
  hint,
  onDismiss,
  autoDismissMs = 10_000,
}: {
  hint: ScreenHint;
  onDismiss: () => void;
  autoDismissMs?: number;
}) {
  const [secondsLeft, setSecondsLeft] = useState(Math.round(autoDismissMs / 1000));

  useEffect(() => {
    const start = Date.now();
    const tick = window.setInterval(() => {
      const left = Math.max(0, Math.round((autoDismissMs - (Date.now() - start)) / 1000));
      setSecondsLeft(left);
      if (left <= 0) {
        window.clearInterval(tick);
        onDismiss();
      }
    }, 250);
    return () => window.clearInterval(tick);
  }, [autoDismissMs, onDismiss]);

  const typeLabel = TYPE_LABELS[hint.content_type] ?? "Bildschirm erkannt";
  const urgencyClass =
    hint.urgency === "high"
      ? "border-l-amber-500 bg-amber-500/5"
      : hint.urgency === "medium"
      ? "border-l-sky-500 bg-sky-500/5"
      : "border-l-primary bg-primary/5";

  return (
    <div className={`rounded-md border border-l-4 ${urgencyClass} px-3 py-2 mt-2 animate-in slide-in-from-bottom-2`}>
      <div className="flex items-start gap-2">
        <Monitor className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="secondary" className="text-[10px]">{typeLabel}</Badge>
            {hint.content_summary && (
              <span className="text-[11px] text-muted-foreground truncate">{hint.content_summary}</span>
            )}
          </div>
          {hint.coaching_hint && (
            <div className="text-sm font-medium leading-snug mt-1">💡 {hint.coaching_hint}</div>
          )}
        </div>
        <Button size="sm" variant="ghost" className="h-6 w-6 p-0 shrink-0" onClick={onDismiss} title="Ausblenden">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="mt-1 h-0.5 w-full overflow-hidden rounded bg-muted">
        <div
          className="h-full bg-primary/60 transition-all"
          style={{ width: `${(secondsLeft / Math.max(1, autoDismissMs / 1000)) * 100}%` }}
        />
      </div>
      <div className="text-[10px] text-muted-foreground text-right mt-0.5">{secondsLeft}s</div>
    </div>
  );
}
