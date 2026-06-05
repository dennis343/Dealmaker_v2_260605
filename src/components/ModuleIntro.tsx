import { useEffect, useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";

interface ModuleIntroProps {
  /** Stable key per module — wird zum Merken des Klappstatus genutzt. */
  storageKey: string;
  /** Plakativer Titel, z. B. "Was ist Marketing Analytics?". */
  title: string;
  /** Kurzer Einleitungssatz (Nutzen in einem Satz). */
  lede: string;
  /** Bullet-Liste: konkrete Vorteile / Use-Cases. */
  benefits: string[];
  /** Optional: kleiner Hinweis am Ende (z. B. Voraussetzungen). */
  footnote?: string;
  /** Standardmäßig eingeklappt nach erstem Lesen. */
  defaultOpen?: boolean;
}

/**
 * Klappbarer Erklärblock für Module / neue Bereiche.
 * Speichert den Klappstatus pro Nutzer im localStorage – einmal verstanden, bleibt zu.
 */
export function ModuleIntro({ storageKey, title, lede, benefits, footnote, defaultOpen = true }: ModuleIntroProps) {
  const key = `module-intro:${storageKey}`;
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === "0") setOpen(false);
      else if (raw === "1") setOpen(true);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = () => {
    setOpen(o => {
      const next = !o;
      try { localStorage.setItem(key, next ? "1" : "0"); } catch {}
      return next;
    });
  };

  return (
    <div className="rounded-lg border bg-muted/30 mb-4">
      <button
        type="button"
        onClick={toggle}
        className="w-full flex items-center gap-2 px-4 py-2.5 text-left"
        aria-expanded={open}
      >
        <Info className="h-4 w-4 text-primary shrink-0" />
        <span className="text-sm font-medium flex-1">{title}</span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="px-4 pb-4 pt-0 space-y-3 text-sm">
          <p className="text-muted-foreground">{lede}</p>
          <ul className="space-y-1.5">
            {benefits.map((b, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-primary mt-1 shrink-0">▸</span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
          {footnote && <p className="text-xs text-muted-foreground border-t pt-2">{footnote}</p>}
        </div>
      )}
    </div>
  );
}
