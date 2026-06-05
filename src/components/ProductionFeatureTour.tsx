import { useEffect, useMemo, useState, useCallback } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { getFeatureTourStatus, setFeatureTourStatus } from "@/lib/feature-tour.functions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Phone, ShieldCheck, Activity, BookOpen, Settings2, Sparkles, X, Voicemail } from "lucide-react";

export const TOUR_KEY = "production-v2";
const FORCE_EVENT = "lovable:start-feature-tour";

/** Trigger the tour from anywhere in the app (e.g. profile button). */
export function startFeatureTour() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(FORCE_EVENT));
  }
}

type Step = {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  cta?: { label: string; path: string };
  /** CSS selector of element to spotlight. If absent or not found → centered modal. */
  target?: string;
};

const STEPS: Step[] = [
  {
    icon: Sparkles,
    title: "Willkommen — kurze Einführung",
    description:
      "Die Seitenleiste ist in drei Bereiche aufgeteilt: ARBEITEN (Dein tägliches CRM), MODULE (Zusatz-Werkzeuge wie Power Dialer, Call-Coach, Sparring, Automationen, Marketing-Analytics) und AUSWERTUNG (Controlling, Reporting, Zahlungs-Forecast). Die Tour dauert ca. 1 Minute und kann jederzeit im Profil neu gestartet werden.",
  },
  {
    icon: Phone,
    title: "Modul · Power Dialer — Dein Anruf-Arbeitsplatz",
    description:
      "Im Bereich MODULE findest Du den „Power Dialer“ (Telefonie). Hier arbeitest Du Leads strukturiert ab: anrufen, Ergebnis festhalten, weiter zum nächsten. Skript und Notizen siehst Du direkt daneben.",
    cta: { label: "Power Dialer öffnen", path: "/power-dialer" },
    target: '[data-tour="sidebar-power-dialer"]',
  },
  {
    icon: Voicemail,
    title: "Nach dem Anruf: Ergebnis festhalten",
    description:
      "Sobald Du auflegst, fragt Dich der Power Dialer: „Wie ist der Anruf gelaufen?“ (z. B. erreicht, Mailbox, nicht erreichbar, Termin vereinbart). Bei Mailbox oder Nicht erreichbar kannst Du mit einem Klick eine vorbereitete Sprachnachricht abspielen lassen — das spart pro Anruf rund 20–30 Sekunden. Wann ein Lead automatisch erneut angerufen wird, legst Du in der Power-Dialer-Konfiguration fest.",
    cta: { label: "Power Dialer öffnen", path: "/power-dialer" },
    target: '[data-tour="sidebar-power-dialer"]',
  },
  {
    icon: Settings2,
    title: "Telefonie einrichten",
    description:
      "Damit Anrufe funktionieren, muss die Telefonie einmal verbunden sein. Öffne unten in der Seitenleiste „Administration → Telefonie“, trag die Zugangsdaten ein und lege die zentrale Rufnummer fest, mit der Dein Team nach außen telefoniert. In Lead-Listen siehst Du dann pro Eintrag, ob die Nummer einsatzbereit (grün), in Vorbereitung (gelb) oder nicht nutzbar (grau) ist.",
    cta: { label: "Telefonie-Einstellungen", path: "/admin/telephony" },
    target: '[data-tour="sidebar-admin"]',
  },
  {
    icon: ShieldCheck,
    title: "Blockierte Anrufe nachvollziehen",
    description:
      "Wenn ein Anruf nicht starten kann (z. B. weil die Telefonie noch nicht verbunden ist), wird das automatisch protokolliert. Unter „Administration → Blockierte Anrufe“ sehen Admins, wer wann welchen Lead nicht erreichen konnte — so weißt Du sofort, wo Du nachjustieren musst.",
    cta: { label: "Blockierte Anrufe öffnen", path: "/admin/call-blocks" },
    target: '[data-tour="sidebar-admin"]',
  },
  {
    icon: Activity,
    title: "Modul · Call-Coach (KI im Gespräch)",
    description:
      "Im Bereich MODULE öffnest Du den „Call-Coach“. Dort findest Du Live-Hinweise während des Telefonats, Aufzeichnung, Transkript, Coaching-Berichte pro Mitarbeiter:in, Gesprächsleitfäden (Playbooks) und eine durchsuchbare Wissensbasis — alles in einem Modul mit Reitern.",
    cta: { label: "Call-Coach öffnen", path: "/calls" },
    target: '[data-tour="sidebar-admin"]',
  },
  {
    icon: BookOpen,
    title: "Hilfe, Handbuch & Tour erneut starten",
    description:
      "Ganz unten in der Seitenleiste findest Du „Mein Profil“ — dort liegen das Handbuch, häufige Fragen und der Knopf, um diese Tour oder die Bereichs-Einführung jederzeit erneut zu starten. Wenn etwas unklar ist, ist das immer der erste Anlaufpunkt.",
    cta: { label: "Zum Profil", path: "/profile?tab=handbuch" },
    target: '[data-tour="sidebar-profile"]',
  },
];

export function ProductionFeatureTour() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const fetchStatus = useServerFn(getFeatureTourStatus);
  const setStatus = useServerFn(setFeatureTourStatus);

  const onAuthShell = pathname.startsWith("/login") || pathname.startsWith("/forgot-password") || pathname.startsWith("/reset-password");

  const { data, isLoading } = useQuery({
    queryKey: ["feature-tour", TOUR_KEY],
    queryFn: () => fetchStatus({ data: { tourKey: TOUR_KEY } }),
    enabled: !onAuthShell,
    staleTime: 60_000,
  });

  const mutate = useMutation({
    mutationFn: (status: "started" | "completed" | "skipped") =>
      setStatus({ data: { tourKey: TOUR_KEY, status } }),
  });

  const [open, setOpen] = useState(false);
  const [forced, setForced] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  // Auto-open from server status
  useEffect(() => {
    if (isLoading || !data) return;
    if (data.status === "pending" || data.status === "started") {
      setOpen(true);
      setStepIdx(0);
      if (data.status === "pending") mutate.mutate("started");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, data?.status]);

  // Listen for explicit re-trigger
  useEffect(() => {
    const handler = () => {
      setForced(true);
      setStepIdx(0);
      setOpen(true);
      mutate.mutate("started");
    };
    window.addEventListener(FORCE_EVENT, handler);
    return () => window.removeEventListener(FORCE_EVENT, handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;
  const progress = useMemo(() => Math.round(((stepIdx + 1) / STEPS.length) * 100), [stepIdx]);

  // Track target rect (re-poll because sidebar collapses, layout shifts)
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!open || !step?.target) {
      setRect(null);
      return;
    }
    let raf = 0;
    const update = () => {
      const el = document.querySelector(step.target!);
      if (el instanceof HTMLElement) {
        const r = el.getBoundingClientRect();
        if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < window.innerHeight) {
          setRect(r);
        } else {
          setRect(null);
        }
      } else {
        setRect(null);
      }
    };
    update();
    const id = window.setInterval(update, 250);
    const onResize = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update); };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
      cancelAnimationFrame(raf);
    };
  }, [open, step?.target, stepIdx]);

  const close = useCallback((status: "completed" | "skipped") => {
    if (!forced) mutate.mutate(status);
    setOpen(false);
    setForced(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forced]);

  if (onAuthShell || !open) return null;

  const Icon = step?.icon ?? Sparkles;

  // CTA: navigate AND advance the tour (or finish if last step). Previously
  // the dialog could get dismissed by navigation focus shift — bug report:
  // "wenn man bei der Tour auf '… öffnen' klickt, verfällt das Touren-Fenster".
  const handleCta = useCallback(() => {
    if (!step?.cta) return;
    navigate({ to: step.cta.path });
    if (isLast) close("completed");
    else setStepIdx((i) => i + 1);
  }, [step, isLast, navigate, close]);

  // Spotlight mode if we have a real, visible target
  if (rect) {
    return (
      <SpotlightOverlay
        rect={rect}
        step={step}
        stepIdx={stepIdx}
        total={STEPS.length}
        progress={progress}
        isLast={isLast}
        onPrev={() => setStepIdx((i) => Math.max(0, i - 1))}
        onNext={() => setStepIdx((i) => i + 1)}
        onSkip={() => close("skipped")}
        onDone={() => close("completed")}
        onCta={handleCta}
      />
    );
  }

  // Fallback: centered modal (welcome + when target not visible)
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) close("skipped"); }}>
      <DialogContent
        className={
          "p-0 gap-0 border-0 sm:border " +
          "max-sm:left-0 max-sm:right-0 max-sm:top-auto max-sm:bottom-0 " +
          "max-sm:translate-x-0 max-sm:translate-y-0 max-sm:w-full max-sm:max-w-full " +
          "max-sm:rounded-b-none max-sm:rounded-t-2xl " +
          "sm:max-w-lg"
        }
      >
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </div>
        <div className="px-5 pt-3 sm:px-6 sm:pt-6">
          <Progress value={progress} className="h-1 mb-4" />
          <DialogHeader>
            <div className="flex items-start gap-3 pr-8">
              <div className="h-10 w-10 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <Icon className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0 text-left">
                <DialogTitle className="font-serif text-lg sm:text-xl leading-tight break-words">
                  {step.title}
                </DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Schritt {stepIdx + 1} von {STEPS.length}
                </p>
              </div>
            </div>
          </DialogHeader>
          <DialogDescription className="mt-3 text-sm leading-relaxed text-foreground/80">
            {step.description}
          </DialogDescription>
          {step.cta && (
            <Button
              variant="outline"
              className="w-full mt-4 h-11"
              onClick={handleCta}
            >
              {step.cta.label}
            </Button>
          )}
        </div>
        <DialogFooter
          className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6 mt-4 border-t sm:border-t-0
                     flex-col-reverse gap-2 sm:flex-row sm:justify-between sm:gap-2
                     pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <Button variant="ghost" onClick={() => close("skipped")} className="w-full sm:w-auto h-11 sm:h-9">
            Tour überspringen
          </Button>
          <div className="flex gap-2 w-full sm:w-auto">
            {stepIdx > 0 && (
              <Button variant="outline" onClick={() => setStepIdx((i) => i - 1)} className="flex-1 sm:flex-none h-11 sm:h-9">
                Zurück
              </Button>
            )}
            {!isLast ? (
              <Button onClick={() => setStepIdx((i) => i + 1)} className="flex-1 sm:flex-none h-11 sm:h-9">
                Weiter
              </Button>
            ) : (
              <Button onClick={() => close("completed")} className="flex-1 sm:flex-none h-11 sm:h-9">
                Fertig
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ──────────────────────────── Spotlight overlay ──────────────────────────── */

function SpotlightOverlay(props: {
  rect: DOMRect;
  step: Step;
  stepIdx: number;
  total: number;
  progress: number;
  isLast: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSkip: () => void;
  onDone: () => void;
  onCta: () => void;
}) {
  const { rect, step, stepIdx, total, progress, isLast, onPrev, onNext, onSkip, onDone, onCta } = props;
  const Icon = step.icon ?? Sparkles;
  const PAD = 8;
  const cutout = {
    x: Math.max(0, rect.left - PAD),
    y: Math.max(0, rect.top - PAD),
    w: rect.width + PAD * 2,
    h: rect.height + PAD * 2,
  };

  // Decide popover position: prefer right of cutout on desktop, otherwise below.
  // On small screens / not enough side space → bottom sheet style.
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const isMobile = vw < 640;

  const popoverStyle: React.CSSProperties = isMobile
    ? { position: "fixed", left: 12, right: 12, bottom: "max(1rem, env(safe-area-inset-bottom))" }
    : (() => {
        const sideRoom = vw - (cutout.x + cutout.w);
        const POP_W = 360;
        if (sideRoom > POP_W + 24) {
          return {
            position: "fixed" as const,
            left: cutout.x + cutout.w + 16,
            top: Math.max(16, Math.min(rect.top, vh - 320)),
            width: POP_W,
          };
        }
        // Place below
        const top = cutout.y + cutout.h + 16;
        return {
          position: "fixed" as const,
          left: Math.max(16, Math.min(cutout.x, vw - POP_W - 16)),
          top: Math.min(top, vh - 320),
          width: POP_W,
        };
      })();

  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true">
      {/* Mask with cutout */}
      <svg className="absolute inset-0 w-full h-full pointer-events-auto" onClick={onSkip}>
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="white" />
            <rect x={cutout.x} y={cutout.y} width={cutout.w} height={cutout.h} rx={10} ry={10} fill="black" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="hsl(0 0% 0% / 0.62)" mask="url(#tour-mask)" />
        <rect
          x={cutout.x}
          y={cutout.y}
          width={cutout.w}
          height={cutout.h}
          rx={10}
          ry={10}
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          className="pointer-events-none animate-pulse"
        />
      </svg>

      {/* Popover */}
      <div
        style={popoverStyle}
        className="rounded-xl border bg-background shadow-2xl p-4 sm:p-5 max-w-[calc(100vw-1.5rem)] sm:max-w-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <Icon className="h-4 w-4" />
            </div>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Schritt {stepIdx + 1} / {total}
            </div>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7 -mr-1" onClick={onSkip} aria-label="Schließen">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <Progress value={progress} className="h-1 mb-3" />
        <h3 className="font-serif text-lg leading-tight">{step.title}</h3>
        <p className="text-sm text-foreground/80 mt-2 leading-relaxed">{step.description}</p>
        {step.cta && (
          <Button variant="outline" size="sm" className="w-full mt-3 h-10" onClick={onCta}>
            {step.cta.label}
          </Button>
        )}
        <div className="flex items-center justify-between gap-2 mt-4">
          <Button variant="ghost" size="sm" onClick={onSkip} className="h-9">
            Überspringen
          </Button>
          <div className="flex gap-2">
            {stepIdx > 0 && (
              <Button variant="outline" size="sm" onClick={onPrev} className="h-9">
                Zurück
              </Button>
            )}
            {!isLast ? (
              <Button size="sm" onClick={onNext} className="h-9">
                Weiter
              </Button>
            ) : (
              <Button size="sm" onClick={onDone} className="h-9">
                Fertig
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
