import { useState, type ReactNode } from "react";
import { ChevronDown, Info } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export type ExplainerSection = {
  title: string;
  items: { label: string; description?: string; tone?: "default" | "good" | "warn" | "bad" }[];
};

export interface ModuleExplainerProps {
  /** Kurze Beschreibung — die ersten 3 Zeilen sind immer sichtbar. */
  intro: string;
  /** Optionale Vorteile (Bullet-Liste). */
  benefits?: string[];
  /** Optionale Detail-Sektionen, z. B. „Parameter" und „Mögliche Ergebnisse". */
  sections?: ExplainerSection[];
  /** Optionaler Footer-Hinweis (z. B. Datenschutz / Disclaimer). */
  footnote?: ReactNode;
  /** Default-State: zugeklappt. */
  defaultOpen?: boolean;
  /** Optionaler Titel über dem Intro. */
  title?: string;
}

const toneClass: Record<string, string> = {
  default: "border-border",
  good: "border-emerald-500/40 bg-emerald-500/5",
  warn: "border-amber-500/40 bg-amber-500/5",
  bad: "border-destructive/40 bg-destructive/5",
};

export function ModuleExplainer({
  intro,
  benefits,
  sections,
  footnote,
  defaultOpen = false,
  title,
}: ModuleExplainerProps) {
  const [open, setOpen] = useState(defaultOpen);
  const hasMore = (benefits?.length ?? 0) > 0 || (sections?.length ?? 0) > 0 || !!footnote;

  return (
    <Card className="p-3 sm:p-4 bg-muted/30">
      <div className="flex items-start gap-2 sm:gap-3">
        <div className="mt-0.5 shrink-0 rounded-full bg-primary/10 p-1.5">
          <Info className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          {title && <div className="font-medium text-sm mb-0.5">{title}</div>}
          <p
            className={`text-sm text-muted-foreground leading-snug ${
              open ? "" : "line-clamp-3"
            }`}
          >
            {intro}
          </p>

          {open && (
            <div className="mt-3 space-y-3">
              {benefits && benefits.length > 0 && (
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-foreground/80 mb-1">
                    Vorteile
                  </div>
                  <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-0.5">
                    {benefits.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {sections?.map((sec, i) => (
                <div key={i}>
                  <div className="text-xs font-semibold uppercase tracking-wide text-foreground/80 mb-1.5">
                    {sec.title}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-1.5">
                    {sec.items.map((it, j) => (
                      <div
                        key={j}
                        className={`text-xs rounded-md border px-2 py-1.5 ${
                          toneClass[it.tone ?? "default"]
                        }`}
                      >
                        <div className="font-medium text-foreground">{it.label}</div>
                        {it.description && (
                          <div className="text-muted-foreground mt-0.5 leading-snug">
                            {it.description}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {footnote && (
                <div className="text-xs text-muted-foreground border-t pt-2">{footnote}</div>
              )}
            </div>
          )}

          {hasMore && (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`}
              />
              {open ? "Weniger anzeigen" : "Mehr erfahren"}
            </button>
          )}
        </div>
        {!open && (
          <Badge variant="outline" className="hidden sm:inline-flex shrink-0 text-[10px]">
            Drill-down
          </Badge>
        )}
      </div>
    </Card>
  );
}
