// ModuleOrientation — pro Modul-Route beim ERSTEN Besuch eine kurze Orientierung
// als Hinweis-Karte einblenden ("Was macht dieses Modul?"). Dismiss wird pro
// Modul in localStorage gespeichert. Bewusst nicht-modal, damit der Nutzer
// sofort weiterarbeiten kann.
import { useEffect, useMemo, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { X, Info, PhoneCall, Headphones, Sparkles, Zap, TrendingUp, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type ModuleHint = {
  /** matched via pathname.startsWith */
  pathPrefix: string;
  storageKey: string;
  icon: LucideIcon;
  title: string;
  purpose: string;     // was macht das Modul – ein Satz
  whatToDo: string;    // erster sinnvoller Schritt
};

const HINTS: ModuleHint[] = [
  {
    pathPrefix: "/power-dialer",
    storageKey: "onboarding:module:power-dialer:v1",
    icon: PhoneCall,
    title: "Modul: Power Dialer (Telefonie)",
    purpose: "Hier rufst Du Leads strukturiert an – Liste abarbeiten, Ergebnis festhalten, weiter zum nächsten Kontakt.",
    whatToDo: "Wähle eine Anruf-Liste oder starte direkt mit dem nächsten offenen Lead. Nach dem Auflegen fragt Dich der Dialer, wie das Gespräch gelaufen ist.",
  },
  {
    pathPrefix: "/calls",
    storageKey: "onboarding:module:calls:v1",
    icon: Headphones,
    title: "Modul: Call-Coach (KI im Gespräch)",
    purpose: "Live-Hinweise während des Anrufs sowie Aufzeichnung, Transkript und Auswertung jedes Gesprächs.",
    whatToDo: "Öffne ein Gespräch in der Liste, um Transkript, Bewertung und Coaching-Tipps zu sehen. Live-Hinweise erscheinen automatisch im nächsten Anruf.",
  },
  {
    pathPrefix: "/sparring",
    storageKey: "onboarding:module:sparring:v1",
    icon: Sparkles,
    title: "Modul: Sparring (KI-Training)",
    purpose: "Übungs-Gespräche mit einer KI: Einwand-Drill, Voice-Sparring und Auswertung – ohne echte Kunden zu „verbrennen“.",
    whatToDo: "Wähle ein Szenario oder einen Einwand und starte eine Übungs-Session. Am Ende bekommst Du Feedback, was gut war und was Du noch übst.",
  },
  {
    pathPrefix: "/automations",
    storageKey: "onboarding:module:automations:v1",
    icon: Zap,
    title: "Modul: Automationen (Workflows)",
    purpose: "E-Mails, Aufgaben und Videocall-Links werden automatisch ausgelöst – z. B. wenn ein Lead in eine neue Pipeline-Phase wechselt.",
    whatToDo: "Lege eine Automation an: „Wenn Phase = X, dann …“. Bestehende Automationen siehst Du in der Liste und kannst sie jederzeit pausieren.",
  },
  {
    pathPrefix: "/analytics",
    storageKey: "onboarding:module:analytics:v1",
    icon: TrendingUp,
    title: "Modul: Marketing-Analytics",
    purpose: "Kampagnen-Performance, Funnel und Kosten aus Meta, Google Ads und LinkedIn an einem Ort.",
    whatToDo: "Verbinde Deine Werbekonten in der Administration. Hier siehst Du danach, wie viele Leads pro Kanal kommen und was sie kosten.",
  },
];

const SKIP_ALL_KEY = "onboarding:module-hints:disabled";

export function ModuleOrientation() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const hint = useMemo(
    () => HINTS.find((h) => pathname.startsWith(h.pathPrefix)),
    [pathname]
  );

  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (!hint) { setDismissed(true); return; }
    try {
      const allOff = localStorage.getItem(SKIP_ALL_KEY) === "1";
      const seen = localStorage.getItem(hint.storageKey);
      setDismissed(allOff || !!seen);
    } catch {
      setDismissed(false);
    }
  }, [hint]);

  if (!hint || dismissed) return null;

  const close = (forever = false) => {
    try {
      localStorage.setItem(hint.storageKey, new Date().toISOString());
      if (forever) localStorage.setItem(SKIP_ALL_KEY, "1");
    } catch {}
    setDismissed(true);
  };

  const Icon = hint.icon;

  return (
    <div className="px-3 sm:px-4 pt-3">
      <div className="relative rounded-xl border border-primary/30 bg-primary/5 p-4 pr-10">
        <button
          type="button"
          onClick={() => close(false)}
          className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
          aria-label="Hinweis schließen"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 shrink-0 rounded-md bg-primary/10 text-primary flex items-center justify-center">
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-base leading-tight">{hint.title}</h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-primary">
                <Info className="h-3 w-3" /> Erste Orientierung
              </span>
            </div>
            <p className="text-sm text-foreground/85 mt-1.5 leading-relaxed">
              <span className="font-medium">Zweck: </span>{hint.purpose}
            </p>
            <p className="text-sm text-foreground/75 mt-1.5 leading-relaxed">
              <span className="font-medium">So fängst Du an: </span>{hint.whatToDo}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => close(false)}>Verstanden</Button>
              <Button size="sm" variant="ghost" onClick={() => close(true)}>
                Diese Hinweise nicht mehr zeigen
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
