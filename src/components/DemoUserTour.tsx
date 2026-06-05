import { useEffect, useMemo, useState, useCallback } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { getFeatureTourStatus, setFeatureTourStatus, setFeatureTourStep } from "@/lib/feature-tour.functions";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Sparkles, BarChart3, Megaphone, Inbox, Target, Users, Phone, Headphones, BookOpen,
  ScrollText, ShieldCheck, Receipt, Settings2, Brain, Activity, Zap, X, Minus, ChevronUp,
} from "lucide-react";

export const DEMO_TOUR_KEY = "demo-user-v1";
const FORCE_EVENT = "lovable:start-demo-tour";

/** Trigger the demo tour from anywhere (e.g. profile button). */
export function startDemoUserTour() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(FORCE_EVENT));
  }
}

type Step = {
  icon: React.ComponentType<{ className?: string }>;
  chapter: string;
  title: string;
  description: string;
  example?: string;
  cta?: { label: string; path: string };
};

/** Vollständiger CRM-Walkthrough für Demo-User: Marketing → Lead → Pipeline → Calls → Coaching → Reporting. */
const STEPS: Step[] = [
  // ─── Kapitel 0: Begrüßung ──────────────────────────────────────────
  {
    icon: Sparkles,
    chapter: "Willkommen",
    title: "Willkommen zur geführten Demo",
    description:
      "Die Seitenleiste ist in drei Bereiche gegliedert: ARBEITEN (tägliches CRM), MODULE (Power Dialer, Call-Coach, Sparring, Automationen, Marketing-Analytics) und AUSWERTUNG (Controlling, Reporting, Zahlungs-Forecast). In rund 5 Minuten führen wir Dich einmal durch den kompletten Vertriebsprozess — von der Anzeige über den eingehenden Lead bis zum unterschriebenen Mandat. Du kannst die Tour jederzeit pausieren oder überspringen und über Profil → Demo erneut starten.",
  },

  // ─── Kapitel 1: Marketing & Quellen ────────────────────────────────
  {
    icon: Megaphone,
    chapter: "1 · Marketing",
    title: "Kampagnen & Anzeigen-Quellen",
    description:
      "Über Marketing-Integrationen verbindest Du Meta Ads, Google Ads, LinkedIn Ads und GA4. Jeder Klick wird mit UTM-Parametern, Click-IDs (fbclid, gclid, li_fat_id) und Geräte-Fingerprint gespeichert — damit später jeder Lead exakt einer Kampagne zugeordnet werden kann.",
    example:
      "Beispiel: Eine Meta-Kampagne „Insolvenz Anwalt Berlin\" generiert 1.200 Klicks. Die App weiß für jeden einzelnen Klick, welche Anzeigengruppe und welches Creative ihn ausgelöst haben.",
    cta: { label: "Marketing-Integrationen ansehen", path: "/admin/marketing-integrations" },
  },
  {
    icon: BarChart3,
    chapter: "1 · Marketing",
    title: "Marketing Analytics — Funnel & Attribution",
    description:
      "Das Add-on Marketing Analytics zeigt den vollen Funnel: Impression → Klick → Lead → Termin → Mandat. Multi-Touch-Attribution gewichtet, welche Kampagne wie viel zum Abschluss beigetragen hat. Alles als CSV exportierbar.",
    example:
      "Beispiel: Google Ads bringt günstige Termine, LinkedIn dagegen die Mandate mit den höchsten Auftragswerten. Die Heatmap zeigt das in einem Chart.",
    cta: { label: "Analytics-Übersicht", path: "/analytics/overview" },
  },

  // ─── Kapitel 2: Lead-Eingang ───────────────────────────────────────
  {
    icon: Inbox,
    chapter: "2 · Lead-Eingang",
    title: "Webhook-Eingang & automatische Anlage",
    description:
      "Leads kommen per Webhook (Funnel, Landingpage, Typeform, Werbeplattform) und werden automatisch angelegt, dedupliziert (Telefon+E-Mail-Hash) und mit der ursprünglichen Marketing-Quelle verknüpft.",
    example:
      "Beispiel: Ein Formular auf Deiner Landingpage feuert einen Webhook. Innerhalb 1 Sekunde existiert der Lead, das Lead-Scoring läuft, der Setter bekommt eine Push-Notification.",
    cta: { label: "Webhook-Audit", path: "/admin/webhooks" },
  },
  {
    icon: Target,
    chapter: "2 · Lead-Eingang",
    title: "Lead-Scoring — Hot, Warm, Cold",
    description:
      "Jeder neue Lead bekommt automatisch einen Score von 0–100 plus Label (Critical/Hot/Warm/Cold). Regeln sind frei konfigurierbar: Schuldenhöhe, Land, Dringlichkeit, Anzahl Kontaktversuche, UTM-Quelle …",
    example:
      "Beispiel: Lead mit > 50 000 € Schulden + Quelle „Google Brand\" + jünger als 60 Min → 87 Punkte → „Hot\" → wird oben in der Pipeline angepinnt.",
    cta: { label: "Scoring-Regeln", path: "/admin/scoring" },
  },

  // ─── Kapitel 3: Pipeline & Lead-Detail ─────────────────────────────
  {
    icon: Users,
    chapter: "3 · Pipeline",
    title: "Pipeline-Board & Phasen-Automationen",
    description:
      "Drag & Drop zwischen den Phasen. Bei jedem Phasenwechsel können Automationen feuern: E-Mail-Vorlage senden, Aufgabe erstellen, Termin vorschlagen, Webhook abfeuern.",
    example:
      "Beispiel: Lead landet in Phase „Termin vereinbart\" → automatischer Versand der Bestätigungsmail mit Zoom-Link, Erinnerung 24h vorher, Erinnerung 1h vorher.",
    cta: { label: "Pipeline öffnen", path: "/leads" },
  },
  {
    icon: ScrollText,
    chapter: "3 · Pipeline",
    title: "Lead-Detail — alles auf einen Blick",
    description:
      "Im Lead-Profil siehst Du Kontakt, Kampagnenquelle, Score-Erklärung, alle Notizen mit Datums-Header, Aufgaben, Anrufhistorie mit Transkripten, E-Mails, Termine und das Audit-Log dieses Leads.",
    example:
      "Beispiel: „Warum ist dieser Lead Hot?\" — Score-Erklärung listet jede Regel auf: +30 Punkte Schuldenhöhe, +20 Dringlichkeit, +15 Quelle … Komplett nachvollziehbar.",
  },

  // ─── Kapitel 4: Telefonie ──────────────────────────────────────────
  {
    icon: Phone,
    chapter: "4 · Telefonie",
    title: "Anrufe — eigenes oder zentrales Endgerät",
    description:
      "Klick auf den Call-Button startet den Anruf wahlweise über die eigene Nummer, das Mobiltelefon oder die zentrale Org-Rufnummer (Placetel, Twilio, sipgate). Der CentralToggle hat drei sichtbare Zustände: aktiv (blau), in Vorbereitung (gelb), inaktiv (grau).",
    example:
      "Beispiel: Wenn die eigene Durchwahl als Spam markiert wurde, sorgt ein Klick auf den Toggle dafür, dass der nächste Anruf über eine frische zentrale Nummer rausgeht — ohne dass der Vertriebler etwas konfigurieren muss.",
    cta: { label: "Telefonie-Admin", path: "/admin/telephony" },
  },
  {
    icon: Zap,
    chapter: "4 · Telefonie",
    title: "Modul · Power Dialer — strukturiertes Massen-Telefonieren",
    description:
      "Im Bereich MODULE findest Du den „Power Dialer“ (Telefonie). Listen abarbeiten ohne nachdenken: Skript einblenden, Anruf, Disposition (Erreicht/Nicht erreicht/Termin/Kein Interesse), automatische Nachbearbeitung, nächster Lead. Ideal für SDR-Sessions und Reaktivierung kalter Leads.",
    example:
      "Beispiel: Eine Liste von 80 nicht-erreichten Leads in 90 Minuten abarbeiten — mit Live-Coach im Hintergrund und automatischer Erinnerung beim nächsten Versuch.",
    cta: { label: "Power Dialer öffnen", path: "/power-dialer" },
  },

  // ─── Kapitel 5: Call-Coach ─────────────────────────────────────────
  {
    icon: Headphones,
    chapter: "5 · Call-Coach",
    title: "Modul · Call-Coach — KI hört live mit",
    description:
      "Im Bereich MODULE öffnest Du den „Call-Coach“. Während des Gesprächs analysiert die KI Sekunde für Sekunde: erkannte Einwände, Kaufsignale, Sentiment des Interessenten, Sprechanteil. Im Floating-Panel siehst Du Empfehlungen in Echtzeit („Frag jetzt nach Budget“, „Einwand Preis erkannt — Antwort einblenden“).",
    example:
      "Beispiel: Kunde sagt „das ist zu teuer“ — die KI schlägt sofort 4 erprobte Antwort-Formulierungen aus dem Standard-Playbook (Dirk Kreuter / Baulig) ein.",
    cta: { label: "Call-Coach öffnen", path: "/calls" },
  },
  {
    icon: BookOpen,
    chapter: "5 · Call-Coach",
    title: "Playbooks & Wissensbasis",
    description:
      "Standard-Playbook mit Einwandbehandlung, Bedarfsanalyse-Fragen und Closing-Formulierungen ist vorinstalliert. Du kannst eigene Einträge ergänzen, Trigger-Phrasen definieren und Antworten mit 👍/👎 bewerten — die Vorschläge werden über Zeit besser.",
    cta: { label: "Playbooks", path: "/admin/call-intelligence?tab=playbooks" },
  },
  {
    icon: Brain,
    chapter: "5 · Call-Coach",
    title: "Coaching-Report — Performance pro Vertriebler",
    description:
      "Pro Setter/Closer: durchschnittliche Sprechanteile, häufigste Einwände, Erfolgsquote pro Skript-Sektion, Top-Lernfelder. Die Heatmap zeigt, welche Skript-Sektionen Reibung erzeugen.",
    example:
      "Beispiel: Vertriebler A scheitert in 73 % der Calls an „muss ich mit Partner besprechen“ → gezieltes 1:1-Coaching mit den Top-Antworten dazu.",
    cta: { label: "Coaching-Report", path: "/admin/call-intelligence?tab=coaching" },
  },

  // ─── Kapitel 6: Skripte, Sparring & Automationen ──────────────────
  {
    icon: ScrollText,
    chapter: "6 · Skripte",
    title: "Live-Skripte — Teleprompter im Call",
    description:
      "Versionierte Gesprächsleitfäden mit Einwand-Antworten und Notiz-Slots pro Sektion werden während des Anrufs eingeblendet. Der KI-Coach (im Modul „Call-Coach“) analysiert Dein Gespräch live und schlägt die nächste Sektion vor.",
    cta: { label: "Live-Skripte", path: "/admin/scripts" },
  },
  {
    icon: Sparkles,
    chapter: "6 · Sparring",
    title: "Modul · Sparring — KI-Training ohne echte Kunden",
    description:
      "Im Bereich MODULE findest Du das „Sparring“: Voice-Sparring, Einwand-Drill und Auswertung. Ideal, um neue Mitarbeiter:innen oder neue Skripte zu üben, ohne echte Leads zu „verbrennen“.",
    cta: { label: "Sparring öffnen", path: "/sparring" },
  },
  {
    icon: Zap,
    chapter: "6 · Automationen",
    title: "Modul · Automationen (Workflows)",
    description:
      "Im Bereich MODULE liegt „Automationen“. E-Mails, Aufgaben und Videocall-Links werden automatisch beim Phasenwechsel ausgelöst — z. B. Bestätigung + Erinnerung 24 h und 1 h vor dem Termin.",
    cta: { label: "Automationen öffnen", path: "/automations" },
  },

  // ─── Kapitel 7: Compliance & Sicherheit ────────────────────────────
  {
    icon: ShieldCheck,
    chapter: "7 · Compliance",
    title: "Aufnahme-Regeln & Audit-Log",
    description:
      "Pro Quelle/Pipeline regelst Du, ob Aufnahmen optional, erforderlich oder verboten sind und wann Transkripte/Audio automatisch ablaufen. Jede Änderung an Leads, Rollen, Telefonie- und Mail-Einstellungen wandert ins Audit-Log mit Vorher/Nachher-JSON.",
    cta: { label: "Audit-Log", path: "/admin/audit" },
  },

  // ─── Kapitel 8: AUSWERTUNG ────────────────────────────────────────
  {
    icon: BarChart3,
    chapter: "8 · Auswertung",
    title: "AUSWERTUNG — Controlling, Reporting & Zahlungs-Forecast",
    description:
      "Der dritte Bereich der Seitenleiste heißt AUSWERTUNG. Hier findest Du Controlling (tägliche Steuerung), Reporting (Auswertungen über Zeiträume und Teams) und den Zahlungs-Forecast (geplante, bezahlte, offene und überfällige Beträge nach Fälligkeits-Monat).",
    cta: { label: "Zahlungs-Forecast öffnen", path: "/payment-forecast" },
  },

  // ─── Kapitel 9: Tarif & Add-ons ───────────────────────────────────
  {
    icon: Receipt,
    chapter: "9 · Tarif",
    title: "Tarif & Add-ons",
    description:
      "Hauptlizenz (Starter/Growth/Scale) plus zwei optionale Add-ons mit jeweils 25 % Aufschlag: Marketing-Analytics und Call-Coach. Beide sind unabhängig zubuchbar — die Hauptlizenz funktioniert vollständig auch ohne Add-ons.",
    cta: { label: "Tarif-Übersicht", path: "/pricing" },
  },

  // ─── Kapitel 10: Admin-Konsole ────────────────────────────────────
  {
    icon: Settings2,
    chapter: "10 · Administration",
    title: "Aufgeräumte Admin-Konsole",
    description:
      "„Administration“ liegt unten in der Seitenleiste (unter den drei Bereichen). Alles, was zusammengehört, ist gruppiert: Telefonie & Calls, Marketing-Integrationen, Sicherheit & Betrieb, Organisation. Per Hover bekommst Du zu jedem Eintrag eine Kurzbeschreibung.",
    cta: { label: "Administration", path: "/admin" },
  },

  // ─── Abschluss ─────────────────────────────────────────────────────
  {
    icon: Activity,
    chapter: "Fertig",
    title: "Du bist startklar",
    description:
      "Das war der schnelle Rundgang. Alle Funktionen findest Du jederzeit in der Seitenleiste — gegliedert in ARBEITEN, MODULE und AUSWERTUNG. Im Profil liegt das Handbuch mit FAQ, dort kannst Du diese Demo-Tour, die Bereichs-Einführung oder die Produkt-Tour jederzeit erneut starten.",
    cta: { label: "Zum Profil", path: "/profile?tab=handbuch" },
  },
];

export function DemoUserTour({ enabled }: { enabled: boolean }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const fetchStatus = useServerFn(getFeatureTourStatus);
  const setStatus = useServerFn(setFeatureTourStatus);
  const persistStep = useServerFn(setFeatureTourStep);

  const onAuthShell =
    pathname.startsWith("/login") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/reset-password");

  const { data, isLoading } = useQuery({
    queryKey: ["feature-tour", DEMO_TOUR_KEY],
    queryFn: () => fetchStatus({ data: { tourKey: DEMO_TOUR_KEY } }),
    enabled: enabled && !onAuthShell,
    staleTime: 60_000,
  });

  const mutate = useMutation({
    mutationFn: (vars: { status: "started" | "completed" | "skipped"; stepIndex?: number }) =>
      setStatus({
        data: { tourKey: DEMO_TOUR_KEY, status: vars.status, stepIndex: vars.stepIndex },
      }),
  });

  const stepMutation = useMutation({
    mutationFn: (stepIndex: number) =>
      persistStep({ data: { tourKey: DEMO_TOUR_KEY, stepIndex } }),
  });

  const [open, setOpen] = useState(false);
  const [forced, setForced] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [hydrated, setHydrated] = useState(false);

  // Auto-open from server status (Demo-User: resume an zuletzt gesehener Station)
  useEffect(() => {
    if (!enabled || isLoading || !data || hydrated) return;
    if (data.status === "pending" || data.status === "started") {
      const resumeIdx = Math.min(
        Math.max(0, Number(data.step_index) || 0),
        STEPS.length - 1,
      );
      setStepIdx(resumeIdx);
      setOpen(true);
      setHydrated(true);
      if (data.status === "pending") mutate.mutate({ status: "started", stepIndex: resumeIdx });
    } else {
      setHydrated(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isLoading, data?.status, hydrated]);

  // Listen for explicit re-trigger (Profil → "Demo-Tour starten")
  useEffect(() => {
    const handler = () => {
      setForced(true);
      setStepIdx(0);
      setOpen(true);
      mutate.mutate({ status: "started", stepIndex: 0 });
    };
    window.addEventListener(FORCE_EVENT, handler);
    return () => window.removeEventListener(FORCE_EVENT, handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;
  const progress = useMemo(() => Math.round(((stepIdx + 1) / STEPS.length) * 100), [stepIdx]);

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(0, next), STEPS.length - 1);
      setStepIdx(clamped);
      // Schritt persistieren, damit beim nächsten Login dort fortgesetzt wird
      if (!forced) stepMutation.mutate(clamped);
    },
    [forced, stepMutation],
  );

  const close = useCallback(
    (status: "completed" | "skipped") => {
      if (!forced) {
        // Beim Überspringen: aktuellen Schritt mit-speichern, damit beim
        // erneuten Start exakt dort wieder eingestiegen wird.
        mutate.mutate({
          status,
          stepIndex: status === "completed" ? STEPS.length - 1 : stepIdx,
        });
      }
      setOpen(false);
      setForced(false);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [forced, stepIdx],
  );

  const [minimized, setMinimized] = useState(false);

  if (onAuthShell || !open) return null;
  const Icon = step?.icon ?? Sparkles;

  // Minimierter Zustand: kleiner Floating-Button rechts unten
  if (minimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 pointer-events-auto">
        <Button
          onClick={() => setMinimized(false)}
          className="h-12 rounded-full shadow-lg gap-2 pl-4 pr-5"
        >
          <Sparkles className="h-4 w-4" />
          Demo-Tour fortsetzen
          <span className="ml-1 text-[11px] opacity-80">{stepIdx + 1}/{STEPS.length}</span>
          <ChevronUp className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none"
      aria-live="polite"
    >
      <div
        className={
          "pointer-events-auto absolute bg-background border shadow-2xl " +
          "max-sm:left-0 max-sm:right-0 max-sm:bottom-0 max-sm:rounded-t-2xl max-sm:rounded-b-none " +
          "sm:bottom-4 sm:right-4 sm:w-[420px] sm:rounded-xl " +
          "max-h-[80vh] flex flex-col overflow-hidden"
        }
        role="dialog"
        aria-label="Demo-Tour"
      >
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className="h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </div>
        <div className="px-5 pt-3 sm:px-5 sm:pt-4 shrink-0">
          <div className="flex items-center justify-between mb-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
              <Sparkles className="h-3.5 w-3.5" /> Demo-Tour
            </span>
            <div className="flex items-center gap-1 -mr-2">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setMinimized(true)}
                aria-label="Tour minimieren"
                title="Minimieren – Hintergrund frei erkunden"
              >
                <Minus className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => close("skipped")}
                aria-label="Tour schließen"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <Progress value={progress} className="h-1 mb-3" />
        </div>
        <div className="px-5 sm:px-5 overflow-y-auto flex-1">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <Icon className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground mb-0.5">
                {step.chapter} · Schritt {stepIdx + 1} / {STEPS.length}
              </p>
              <h2 className="font-serif text-base sm:text-lg leading-tight break-words">
                {step.title}
              </h2>
            </div>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-foreground/85">
            {step.description}
          </p>
          {step.example && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2.5 text-[13px] leading-relaxed text-amber-900">
              <span className="font-semibold">Praxisbeispiel: </span>
              {step.example.replace(/^Beispiel: ?/, "")}
            </div>
          )}
          {step.cta && (
            <Button
              variant="outline"
              className="w-full mt-4 h-10"
              onClick={() => navigate({ to: step.cta!.path })}
            >
              {step.cta.label}
            </Button>
          )}
          <p className="mt-3 mb-1 text-[11px] text-muted-foreground">
            Tipp: Über den Minus-Button oben kannst Du die Tour einklappen und alles im Hintergrund frei erkunden.
          </p>
        </div>
        <div
          className="px-5 pb-4 pt-3 sm:px-5 sm:pb-4 mt-2 border-t shrink-0
                     flex flex-row gap-2 justify-between
                     pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <Button
            variant="ghost"
            onClick={() => close("skipped")}
            size="sm"
          >
            Überspringen
          </Button>
          <div className="flex gap-2">
            {stepIdx > 0 && (
              <Button variant="outline" size="sm" onClick={() => goTo(stepIdx - 1)}>
                Zurück
              </Button>
            )}
            {!isLast ? (
              <Button size="sm" onClick={() => goTo(stepIdx + 1)}>
                Weiter
              </Button>
            ) : (
              <Button size="sm" onClick={() => close("completed")}>
                Tour abschließen
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
