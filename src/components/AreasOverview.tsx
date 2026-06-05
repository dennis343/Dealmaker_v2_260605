// AreasOverview — kurzes Einstiegs-Onboarding, das die drei Sidebar-Bereiche
// in einfacher Sprache erklärt. Wird genau einmal pro Browser/User gezeigt
// (localStorage). Kann später erneut über das Profil gestartet werden.
import { useEffect, useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Briefcase, Boxes, BarChart3, Sparkles } from "lucide-react";

const STORAGE_KEY = "onboarding:areas-overview:v1";
const FORCE_EVENT = "lovable:start-areas-overview";

export function startAreasOverview() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(FORCE_EVENT));
  }
}

const AREAS = [
  {
    icon: Briefcase,
    label: "ARBEITEN",
    text: "Dein tägliches CRM: Dashboard, Leads, Pipeline, Aufgaben, Termine und Suche. Alles, was Du jeden Tag brauchst.",
  },
  {
    icon: Boxes,
    label: "MODULE",
    text: "Zusatz-Werkzeuge mit klarem Zweck – z. B. Power Dialer (Telefonie), Call-Coach (KI im Gespräch), Sparring (KI-Training), Automationen und Marketing-Analytics. Jedes Modul ist mit „Modul“ gekennzeichnet.",
  },
  {
    icon: BarChart3,
    label: "AUSWERTUNG",
    text: "Zahlen und Berichte: Controlling für den Tag, Reporting für längere Zeiträume.",
  },
];

export function AreasOverview() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) {
        // kurze Verzögerung, damit Layout/Sidebar zuerst da sind
        const t = window.setTimeout(() => setOpen(true), 600);
        return () => window.clearTimeout(t);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener(FORCE_EVENT, handler);
    return () => window.removeEventListener(FORCE_EVENT, handler);
  }, []);

  const close = () => {
    try { localStorage.setItem(STORAGE_KEY, new Date().toISOString()); } catch {}
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="font-serif text-xl">So findest Du Dich zurecht</DialogTitle>
              <DialogDescription className="text-xs">
                Die Seitenleiste ist in drei einfache Bereiche aufgeteilt.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ul className="mt-2 space-y-3">
          {AREAS.map((a) => (
            <li key={a.label} className="flex gap-3 rounded-lg border bg-card p-3">
              <div className="h-8 w-8 shrink-0 rounded-md bg-muted text-foreground flex items-center justify-center">
                <a.icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {a.label}
                </div>
                <p className="text-sm text-foreground/85 leading-relaxed mt-0.5">{a.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="text-xs text-muted-foreground mt-2">
          Tipp: Wenn Du ein Modul zum ersten Mal öffnest, bekommst Du oben eine kurze Orientierung,
          was es macht. Diese Einführung kannst Du im Profil jederzeit erneut starten.
        </p>

        <DialogFooter>
          <Button onClick={close} className="w-full sm:w-auto">Verstanden</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
