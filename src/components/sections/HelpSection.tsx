import { Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useEffect, useState } from "react";
import {
  UserCircle, Phone, Mail, Headphones, KanbanSquare, CheckSquare,
  Calendar, Search, BarChart3, PhoneCall, Users, History, Bell,
  ShieldCheck, Smartphone, Sparkles, ArrowRight, BookOpen,
  ScrollText, PhoneForwarded, Activity, HelpCircle, Video, Zap,
  Settings2, MessageSquare, Receipt, Gauge, FileWarning,
  KeyRound, Webhook, Target, ListChecks, Layers, Brain, Building2,
  LineChart, AlertTriangle, TrendingUp,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { requestWelcomeDialogReopen } from "@/components/WelcomeDialog";
import { useNavigate } from "@tanstack/react-router";

type Step = { id: string; title: string; description: string; to: string; icon: any; cta: string; };

const onboarding: Step[] = [
  { id: "profile", title: "1. Profil ausfüllen", description: "Hinterlege deinen Namen, ein Profilbild, deine Rolle und Kontaktdaten. Diese Infos erscheinen in Notizen, Aufgaben und Anrufprotokollen.", to: "/profile", icon: UserCircle, cta: "Zum Profil" },
  { id: "email", title: "2. E-Mail verbinden", description: "Verbinde dein Postfach, damit ausgehende E-Mails über deine Adresse versendet und Antworten automatisch dem richtigen Lead zugeordnet werden.", to: "/profile?tab=verbindungen", icon: Mail, cta: "E-Mail einrichten" },
  { id: "phone", title: "3. Telefonie verbinden", description: "Koppele deinen Telefonie-Anbieter (Sipgate, Placetel, Twilio …) oder ein Tischtelefon. So werden Anrufe automatisch erfasst und aufgezeichnet.", to: "/profile?tab=verbindungen", icon: Phone, cta: "Telefonie einrichten" },
  { id: "video", title: "4. Video-Dienst verbinden", description: "Verknüpfe Zoom oder Google Meet, damit Termine automatisch mit Meeting-Link versendet werden – inkl. Default-Anbieter pro Nutzer.", to: "/profile/video-integrations", icon: Video, cta: "Video verbinden" },
  { id: "device", title: "5. Gerät koppeln (optional)", description: "Koppele dein Smartphone oder Headset, um Anrufe direkt über die App zu starten und zu beenden. Maximal 3 aktive Geräte pro Nutzer.", to: "/profile?tab=geraete", icon: Smartphone, cta: "Geräte verwalten" },
  { id: "2fa", title: "6. Zwei-Faktor-Authentifizierung aktivieren", description: "Schütze deinen Account mit 2FA. Pflicht in den meisten Organisationen für Setter und Closer.", to: "/profile?tab=sicherheit", icon: ShieldCheck, cta: "2FA aktivieren" },
  { id: "voicemail", title: "7. Voicemail-Drop einrichten (optional)", description: 'Hinterlege unter Administration → KI-Voice-Agent eine Audio-URL oder einen Text-Baustein für die Mailbox. Im Modul „Power Dialer" kannst Du dann bei "Mailbox"/"Nicht erreichbar" mit einem Klick eine fertige Nachricht abspielen lassen – spart 20–30 Sek. pro Call.', to: "/admin/fonio", icon: PhoneCall, cta: "KI-Voice-Agent öffnen" },
  { id: "tour", title: "8. Produkt-Tour ansehen", description: "Beim ersten Login erscheint eine kurze Tour mit den wichtigsten Bereichen (ARBEITEN, MODULE, AUSWERTUNG) und Funktionen — Power Dialer, Call-Coach, Voicemail-Drop, zentrale Rufnummer, Audit, Performance, Hilfe. Sie wird automatisch nur einmal gezeigt.", to: "/", icon: Sparkles, cta: "Zum Dashboard" },
];

const sections: { title: string; icon: any; body: string; to?: string; area?: string }[] = [
  // ─── ARBEITEN (täglicher CRM-Alltag) ───────────────────────────────
  { area: "ARBEITEN", title: "Dashboard", icon: Sparkles, to: "/", body: "Dein Tagesüberblick: offene Aufgaben, anstehende Termine, neue Leads und persönliche KPIs." },
  { area: "ARBEITEN", title: "Leads", icon: Users, to: "/leads", body: "Alle Leads deiner Organisation. Filter nach Status, Quelle, Land oder Zuständigkeit." },
  { area: "ARBEITEN", title: "Pipeline", icon: KanbanSquare, to: "/pipeline", body: "Visuelle Verkaufspipeline. Leads per Drag & Drop zwischen den Phasen verschieben." },
  { area: "ARBEITEN", title: "Aufgaben", icon: CheckSquare, to: "/tasks", body: "Wiedervorlagen und To-dos. Klick öffnet den Bearbeiten-Dialog." },
  { area: "ARBEITEN", title: "Termine", icon: Calendar, to: "/appointments", body: "Anstehende Beratungs- und Abschlusstermine. Calendly synchronisiert automatisch." },
  { area: "ARBEITEN", title: "Globale Suche", icon: Search, to: "/search", body: "Schnellsuche über Kontakte, Leads, Notizen und Aufgaben." },

  // ─── MODULE (Zusatz-Werkzeuge mit klarem Zweck) ───────────────────
  { area: "MODULE", title: "Power Dialer (Modul · Telefonie)", icon: PhoneCall, to: "/power-dialer", body: "Listen abtelefonieren mit automatischer Vorwahl und Notiz-Dialog nach jedem Call. Optional ausgehend über die zentrale Org-Rufnummer. Kombiniert menschliche Anrufe und KI-Voice-Agent-Kampagnen." },
  { area: "MODULE", title: "Call-Coach (Modul · KI im Gespräch)", icon: Headphones, to: "/calls", body: "Live-Hinweise während des Anrufs sowie Aufzeichnungen mit Transkript, Stimmungsanalyse und KI-Coaching jedes Gesprächs." },
  { area: "MODULE", title: "Sparring (Modul · KI-Training)", icon: Sparkles, to: "/sparring", body: "Voice-Sparring, Einwand-Drill und Auswertung – Übungs-Gespräche mit KI, ohne echte Kunden zu „verbrennen“." },
  { area: "MODULE", title: "Automationen (Modul · Workflows)", icon: Zap, to: "/automations", body: "E-Mail-Vorlagen, Aufgaben, Video-Termine und Webhooks automatisch beim Phasenwechsel auslösen. Vorlagen unter Automationen → Vorlagen." },
  { area: "MODULE", title: "Marketing-Analytics (Modul · Marketing)", icon: BarChart3, to: "/analytics", body: "Kompletter Funnel von Anzeige bis Abschluss inkl. Attribution & CSV-Export aus Meta, Google Ads & LinkedIn." },

  // ─── AUSWERTUNG (Steuerung & Reporting) ───────────────────────────
  { area: "AUSWERTUNG", title: "Controlling", icon: BarChart3, to: "/controlling", body: "Tägliche Steuerung: Aktivitäten, Conversion und Setter/Closer-Leistung." },
  { area: "AUSWERTUNG", title: "Reporting", icon: LineChart, to: "/reporting", body: "Auswertungen über Zeiträume, Teams und Kampagnen – für Leitung & Geschäftsführung." },
  { area: "AUSWERTUNG", title: "Zahlungs-Forecast", icon: TrendingUp, to: "/payment-forecast", body: "Zahlungseingänge aus allen Aufträgen, gruppiert nach Fälligkeits-Monat. Geplant, bezahlt, offen, überfällig." },

  // ─── Live-Skripte & Coach-Auswertung (Admin) ──────────────────────
  { area: "ADMIN", title: "Live-Skripte & Coach (Admin)", icon: ScrollText, to: "/admin/scripts", body: "Eigene Gesprächsleitfäden mit Live-Teleprompter im Anruf, KI-Coach-Tipps in Echtzeit und einer Performance-Auswertung pro Skript-Version inkl. Sektion-Heatmap und Tagesverlauf." },
  { area: "ADMIN", title: "Zentrale Org-Rufnummer (Admin)", icon: PhoneForwarded, to: "/admin/telephony", body: "Admin hinterlegt eine zentrale Nummer, die der gesamte Vertrieb per Klick als ausgehende Caller-ID nutzen kann – ideal, wenn die eigene Nummer von Leads geblockt wird." },
  { area: "PERSÖNLICH", title: "Verknüpfte Geräte", icon: Smartphone, to: "/devices", body: "Smartphone, Headset oder Tischgerät per QR/Code koppeln (max. 3 aktiv pro Nutzer). Status, letzter Kontakt und Push-Berechtigung sichtbar." },
  { area: "PERSÖNLICH", title: "Video-Dienste", icon: Video, to: "/profile/video-integrations", body: "Zoom oder Google Meet pro Nutzer verknüpfen. Tokens werden serverseitig automatisch erneuert; eine Integration kann als Standard markiert werden." },
  { area: "ADMIN", title: "Telefonie & Calls (Admin)", icon: PhoneCall, to: "/admin/telephony", body: "Sammel-Bereich: Anbindung der Telefonanlage, Call-Coach & Coaching, Aufnahme-Regeln, Anruf-Audit, Blockierte Anrufe und KI-Voice-Agent." },
  { area: "ADMIN", title: "Anruf-Audit (Admin)", icon: PhoneCall, to: "/admin/telephony-calls", body: "Roher Anruf-Stream der Telefonie-Anbindung – nützlich für Debugging fehlender Verknüpfungen." },
  { area: "ADMIN", title: "Organisations-Profil (Admin)", icon: Building2, to: "/admin/organization", body: "Branche, Hauptthema, Tonalität, Absender, Domain und Schalter, welche KI-Funktionen den Org-Kontext verwenden – nur für Super Admins." },
  { area: "ADMIN", title: "Audit-Log", icon: ShieldCheck, to: "/admin/audit", body: "Org-scoped Protokoll aller relevanten Änderungen an Leads, Konten, Rollen und Konfiguration. Sichtbar nur für Admins." },
  { area: "ADMIN", title: "Blockierte Anrufe", icon: FileWarning, to: "/admin/call-blocks", body: "Auflistung aller Call-Versuche, die wegen fehlender oder nicht aktivierter Telefonie-API blockiert wurden – inkl. zentraler Nummer, Nutzer und Zeitstempel." },
  { area: "ADMIN", title: "Performance-Monitor", icon: Gauge, to: "/admin/perf", body: "Render-Zeiten und Häufigkeit der Label-/Beschreibungs-Berechnung pro Admin- und Analytics-Page. Hilft, Regressionen früh zu erkennen." },
  { area: "ADMIN", title: "Feedback (Admin)", icon: MessageSquare, to: "/admin/feedback", body: "Sammelt Bug-Reports, Feature-Wünsche und Fragen aus dem Feedback-Widget – mit Screenshot, URL und Status." },
  { area: "ADMIN", title: "Tarif & Abrechnung", icon: Receipt, to: "/admin/billing", body: "Aktueller Plan, Sitzplatz-Auslastung, Trial-Verwaltung und Plan-Wechsel-Anfragen." },
  { area: "PERSÖNLICH", title: "Sicherheit", icon: ShieldCheck, to: "/security", body: "2FA-Status, aktive Sessions und Sicherheits-Hinweise zu deinem Konto." },
  { area: "PERSÖNLICH", title: "Benachrichtigungen", icon: Bell, body: "Die Glocke oben links zeigt neue Aufgaben, zugewiesene Leads und Systemmeldungen." },
  { area: "PERSÖNLICH", title: "Changelog", icon: History, to: "/profile?tab=changelog", body: "Alle Neuerungen und Verbesserungen dieser App – chronologisch, mit MESZ-Zeitstempel." },

  // ─── Weitere Admin-Sub-Bereiche ───────────────────────────────────
  { area: "ADMIN", title: "Benutzer & Rollen (Admin)", icon: Users, to: "/admin/users", body: "Mitglieder einladen, Rollen und Berechtigungen vergeben, Status (aktiv, pending, gesperrt) verwalten. Rollen leben in roles + organization_members – nie auf profiles." },
  { area: "ADMIN", title: "Teams (Admin)", icon: Building2, to: "/admin/teams", body: "Vertriebsteams strukturieren, Team-Lead zuweisen. Team-Leads sehen die Calls ihrer Mitglieder über is_team_lead_for(...)." },
  { area: "ADMIN", title: "Lead-Scoring (Admin)", icon: Target, to: "/admin/scoring", body: "Scoring-Profile mit Regeln (Schuldsumme, Land, Anlass, Aktivität). Werden bei jedem Lead-Update neu berechnet (recalculate_lead_score). Label: cold/warm/hot/critical." },
  { area: "ADMIN", title: "Custom Fields (Admin)", icon: ListChecks, to: "/admin/fields", body: "Eigene Felder für Leads/Kontakte definieren – Text, Zahl, Auswahl, Datum. Werden im Lead-Detail unter Custom Fields angezeigt und in CSV-Exporte übernommen." },
  { area: "ADMIN", title: "Calendly (Admin)", icon: Calendar, to: "/admin/calendly", body: "Org-weite Calendly-Anbindung für automatische Termin-Synchronisation aus mehreren Calendly-Accounts." },
  { area: "ADMIN", title: "Marketing-Integrationen (Admin)", icon: BarChart3, to: "/admin/marketing-integrations", body: "Meta Ads, Google Ads, LinkedIn Ads, GA4 verknüpfen. Liefert Daten für das Modul Marketing-Analytics, Funnel und Attribution." },
  { area: "ADMIN", title: "API & Webhooks (Admin)", icon: Webhook, to: "/admin/api", body: "Eigene API-Clients (HMAC-Signatur, Rate-Limit) und Outbound-Webhooks (lead.created, lead.stage_changed, deal.won, …) verwalten." },
  { area: "ADMIN", title: "Call-Coach & Coaching (Admin)", icon: Headphones, to: "/admin/call-intelligence", body: "Aufzeichnungen, Transkripte, Live-Coach-Tipps, Coaching-Report (Vertriebler-Performance & Einwand-Hotspots), Playbooks, Wissensbasis und Vorschlag-Queue – alles in einem Bereich mit Reitern." },
  { area: "ADMIN", title: "Aufnahme-Regeln (Admin)", icon: ShieldCheck, to: "/admin/calls", body: "Recording-Policies pro Lead-Quelle/Pipeline (Zustimmung erforderlich, Speicherdauer, Transkript-TTL)." },
  { area: "ADMIN", title: "Modul-Status (Admin)", icon: Layers, to: "/admin/modules", body: "Health pro Modul (E-Mail-Queue, Outbound-Webhooks, Calls). Wird per refresh_module_status laufend aktualisiert." },
  { area: "ADMIN", title: "Org-Video-Integrationen (Admin)", icon: Video, to: "/admin/video-integrations", body: "Org-weite Zoom/Google-Meet-Anbindung (z. B. zentrales Konto), unabhängig von der persönlichen Verbindung jedes Nutzers." },
  { area: "ADMIN", title: "KI-Voice-Agent (Admin)", icon: Phone, to: "/admin/fonio", body: "Konfiguration des KI-Voice-Agenten (aktuell Fonio): Tenants, Routing, Recording, Voicemail-Texte." },
  { area: "ADMIN", title: "Deploy & Releases (Admin)", icon: KeyRound, to: "/admin/deploy", body: "Aktuelle App-Version, Edge-Function-Status und Release-Notizen aus dem Repo." },
  { area: "PERSÖNLICH", title: "Tarif-Übersicht (öffentlich)", icon: Receipt, to: "/pricing", body: "Öffentliche Tarif-Übersicht mit allen Add-ons – kann auch Interessenten geteilt werden." },
];

const SECTION_GROUPS: { area: string; label: string; description: string }[] = [
  { area: "ARBEITEN", label: "ARBEITEN", description: "Dein tägliches CRM – die Einträge, die Du jeden Tag brauchst." },
  { area: "MODULE", label: "MODULE", description: "Zusatz-Werkzeuge mit klarem Zweck. Jeder Eintrag in der Seitenleiste mit „Modul“ markiert." },
  { area: "AUSWERTUNG", label: "AUSWERTUNG", description: "Zahlen und Berichte: Controlling für den Tag, Reporting & Forecast für längere Zeiträume." },
  { area: "ADMIN", label: "Administration", description: "Konfiguration & Betrieb der Instanz – sichtbar für Admins." },
  { area: "PERSÖNLICH", label: "Mein Profil", description: "Persönliche Einstellungen, Verbindungen, Geräte und Hilfe." },
];

export function HelpSection({ withHeader = true }: { withHeader?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const storageKey = `onboarding:${user?.id ?? "anon"}`;
  const [done, setDone] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setDone(JSON.parse(raw));
    } catch {}
  }, [storageKey]);

  const toggle = (id: string) => {
    setDone((d) => {
      const next = { ...d, [id]: !d[id] };
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const completed = onboarding.filter((s) => done[s.id]).length;
  const total = onboarding.length;
  const pct = Math.round((completed / total) * 100);

  return (
    <div className="space-y-10">
      {withHeader && (
        <header className="space-y-2">
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <BookOpen className="h-4 w-4" /> Benutzerhandbuch
          </div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl">Willkommen an Bord</h2>
              <p className="text-muted-foreground max-w-2xl text-sm">
                Diese Seite führt dich durch die Ersteinrichtung und erklärt die wichtigsten Funktionen.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                requestWelcomeDialogReopen(user?.id);
                navigate({ to: "/" });
              }}
            >
              <Sparkles className="h-3.5 w-3.5 mr-1" /> Willkommens-Dialog erneut zeigen
            </Button>
          </div>
        </header>
      )}

      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h3 className="font-serif text-xl">Onboarding-Checkliste</h3>
            <p className="text-sm text-muted-foreground">{completed} von {total} Schritten erledigt</p>
          </div>
          <Badge variant={pct === 100 ? "default" : "secondary"}>{pct}%</Badge>
        </div>

        <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
          <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>

        <div className="space-y-3">
          {onboarding.map((step) => {
            const Icon = step.icon;
            const isDone = !!done[step.id];
            return (
              <Card key={step.id} className={`p-4 flex flex-col sm:flex-row gap-3 sm:gap-4 sm:items-start transition ${isDone ? "opacity-60" : ""}`}>
                <div className="flex gap-3 flex-1 min-w-0">
                  <Checkbox checked={isDone} onCheckedChange={() => toggle(step.id)} className="mt-1 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Icon className="h-4 w-4 text-primary shrink-0" />
                      <h4 className={`font-medium ${isDone ? "line-through" : ""}`}>{step.title}</h4>
                    </div>
                    <p className="text-sm text-muted-foreground">{step.description}</p>
                  </div>
                </div>
                <Button asChild size="sm" variant={isDone ? "outline" : "default"} className="w-full sm:w-auto sm:shrink-0">
                  <a href={step.to}>{step.cta} <ArrowRight className="h-3.5 w-3.5 ml-1" /></a>
                </Button>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="space-y-6">
        <div>
          <h3 className="font-serif text-xl">Funktionen im Überblick</h3>
          <p className="text-sm text-muted-foreground">
            Sortiert wie die Seitenleiste: <strong>ARBEITEN</strong> (täglicher CRM-Alltag), <strong>MODULE</strong> (Zusatz-Werkzeuge mit klarem Zweck), <strong>AUSWERTUNG</strong> (Controlling, Reporting, Zahlungs-Forecast). Darunter Administration und persönliche Einstellungen.
          </p>
        </div>
        {SECTION_GROUPS.map((g) => {
          const items = sections.filter((s) => s.area === g.area);
          if (items.length === 0) return null;
          return (
            <div key={g.area} className="space-y-3">
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-primary">{g.label}</h4>
                <p className="text-xs text-muted-foreground">{g.description}</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {items.map((s) => {
                  const Icon = s.icon;
                  const card = (
                    <Card className="p-5 h-full hover:bg-muted/30 transition">
                      <div className="flex items-center gap-2 mb-2">
                        <Icon className="h-5 w-5 text-primary" />
                        <h4 className="font-medium">{s.title}</h4>
                      </div>
                      <p className="text-sm text-muted-foreground">{s.body}</p>
                    </Card>
                  );
                  return s.to ? (
                    <a key={s.title} href={s.to}>{card}</a>
                  ) : (
                    <div key={s.title}>{card}</div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>


      <section className="space-y-3">
        <h3 className="font-serif text-xl">Tipps für den Einstieg</h3>
        <Card className="p-5 space-y-3 text-sm">
          <p><strong>Tastenkürzel:</strong> Über die globale Suche findest du jeden Kontakt oder Lead in Sekunden.</p>
          <p><strong>Notizen statt Gedächtnis:</strong> Hinterlege nach jedem Anruf eine kurze Notiz im Lead.</p>
          <p><strong>Aufgaben mit Fälligkeit:</strong> Setze immer ein Fälligkeitsdatum.</p>
          <p><strong>Feedback:</strong> Über das Feedback-Widget unten rechts kannst du Wünsche einreichen.</p>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-primary" />
          <h3 className="font-serif text-xl">Häufige Fragen (FAQ)</h3>
        </div>
        <p className="text-sm text-muted-foreground">Antworten zu den neuesten Funktionen und gängigen Stolpersteinen.</p>
        <Card className="p-2 sm:p-4">
          <Accordion type="multiple" className="w-full">
            <AccordionItem value="addons-pricing">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Receipt className="h-4 w-4 text-primary" /> Welche Add-ons gibt es zusätzlich zur Hauptlizenz?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Die Hauptlizenz (Starter / Growth / Scale) enthält den vollen CRM-, Pipeline- und Telefonie-Workflow. Zwei Bereiche sind als optionale Add-ons buchbar und kosten jeweils <strong>25 % Aufschlag auf die monatliche Hauptlizenz</strong>:</p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li><strong>Marketing Analytics</strong> – Funnel, Attribution, Kampagnen-ROI und Webhook-Auswertungen über Meta/Google/LinkedIn Ads & GA4.</li>
                  <li><strong>Call-Coach</strong> – Aufnahmen, Transkripte, Sentiment, Live-Coach, Coaching-Report, Playbooks und Wissensbasis.</li>
                </ul>
                <p>Beide Add-ons sind unabhängig voneinander aktivierbar in <Link to="/admin/billing" className="underline">Administration → Tarif & Abrechnung</Link>. Eine vollständige Übersicht inkl. Preisstufen findest du unter <Link to="/pricing" className="underline">Tarif-Übersicht</Link>.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="central-number">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><PhoneForwarded className="h-4 w-4 text-primary" /> Wie nutze ich die zentrale Org-Rufnummer für ausgehende Anrufe?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Sobald ein Admin unter <Link to="/admin/telephony" className="underline">Administration → Telefonie</Link> eine zentrale Rufnummer hinterlegt hat, erscheint neben jedem Anrufen-Button (Lead-Liste, Lead-Detail, Power-Dialer) ein kleiner <PhoneForwarded className="inline h-3.5 w-3.5" />-Button.</p>
                <p>Ein Klick schaltet den nächsten ausgehenden Anruf über die zentrale Nummer aus. Die Wahl bleibt geräteweit gespeichert und ist auch im Power-Dialer aktiv – synchron in allen offenen Tabs. Erneuter Klick schaltet zurück auf die eigene Nummer.</p>
                <p><strong>Wann sinnvoll?</strong> Wenn die eigene Durchwahl von Leads geblockt wird oder als „Spam" markiert wurde, hebt eine frische zentrale Nummer die Annahmequote spürbar.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="central-toggle-states">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><PhoneForwarded className="h-4 w-4 text-primary" /> Was bedeuten die drei Zustände des Zentral-Toggles?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Der <PhoneForwarded className="inline h-3.5 w-3.5" />-Button neben jedem Anruf-Button hat drei klar unterscheidbare Zustände:</p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-foreground">Aktiv (blau, Beschriftung „Zentral"):</strong> Zentrale Nummer ist hinterlegt, vom Admin freigegeben und die Telefonie-API ist aktiv. Der nächste Anruf läuft über die Org-Nummer. Tooltip zeigt Label und Nummer; ein Klick schaltet zurück auf deine eigene Nummer.
                  </li>
                  <li>
                    <strong className="text-foreground">In Vorbereitung (gelb, nur Icon):</strong> Eine zentrale Nummer ist im Admin hinterlegt, aber die Telefonie-API ist noch nicht aktiviert. Klick auf den Toggle zeigt einen Hinweis-Toast mit dem genauen Pfad: <code>Administration → Telefonie → API aktivieren</code>. Anrufe gehen so lange über deine eigene Nummer.
                  </li>
                  <li>
                    <strong className="text-foreground">Inaktiv (grau, nur Icon):</strong> Toggle aus – Anrufe gehen über deine eigene Nummer. Klick aktiviert die zentrale Nummer (sofern verfügbar).
                  </li>
                </ul>
                <p>Versucht ein Vertriebler trotz nicht aktiver API einen Anruf über die zentrale Nummer zu starten, blockiert die App den Anruf, zeigt einen Toast mit dem konkreten Pfad <Link to="/admin/telephony" className="underline">Administration → Telefonie</Link> und legt den Vorgang im Audit-Log <Link to="/admin/call-blocks" className="underline">Administration → Sicherheit & Betrieb → Blockierte Anrufe</Link> ab.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="live-scripts">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><ScrollText className="h-4 w-4 text-primary" /> Was sind Live-Skripte und wie aktiviere ich sie?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Live-Skripte sind versionierte Gesprächsleitfäden, die während eines Anrufs als Teleprompter eingeblendet werden – inkl. Einwand-Antworten und Notiz-Slots pro Sektion.</p>
                <p>Anlegen unter <Link to="/admin/scripts" className="underline">Administration → Live-Skripte</Link>. Beim Start eines Calls wählst du im Setup-Dialog das passende Skript (oder es wird automatisch zur Pipeline-Phase vorgeschlagen).</p>
                <p>Der KI-Coach analysiert dein Gespräch live und blendet Tipps ein („Frag jetzt nach Budget", „Einwand erkannt"). Du kannst jeden Tipp mit 👍/👎 bewerten – das System lernt daraus für die nächste Skript-Version.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="coach-heatmap">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /> Was zeigt die Coach-Heatmap im Skript-Dashboard?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Unter <Link to="/admin/scripts/analytics" className="underline">Administration → Live-Skripte → Auswertung</Link> findest du pro Skript zwei neue Diagramme:</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Sektion-Heatmap:</strong> zeigt pro Skript-Sektion, wie oft der Coach gewarnt oder Chancen gemeldet hat – plus die Hilfsquote der Tipps.</li>
                  <li><strong>Tagesverlauf:</strong> visualisiert Tipp-Volumen und durchschnittliche Hilfsquote pro Tag.</li>
                </ul>
                <p>So erkennst du sofort, welche Sektionen Reibung erzeugen und ob deine Skript-Iterationen die Tipp-Qualität messbar verbessern.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="navigation">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-primary" /> Wo finde ich Beschreibungen zu Menüpunkten?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Jeder Eintrag in der linken Seitenleiste (Bereich ARBEITEN/MODULE/AUSWERTUNG), in den Profil-Tabs, in Marketing-Analytics und in der Administration zeigt beim Hovern eine Kurzbeschreibung. In Profil und Admin erscheint die aktuelle Beschreibung zusätzlich direkt über dem Inhaltsbereich.</p>
                <p>Reicht das nicht? Im <Link to="/profile?tab=handbuch" className="underline">Handbuch</Link> (diese Seite) findest du jeden Bereich noch einmal mit längerer Erklärung und direktem Link.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="email-templates">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Mail className="h-4 w-4 text-primary" /> Wo lege ich E-Mail-Vorlagen für Phasen-Automationen an?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Vorlagen sind ein Unterbereich der Phasen-Automationen: <Link to="/automations/templates" className="underline">Automationen → Vorlagen</Link>. Dort kannst du Bausteine mit Platzhaltern wie <code>{"{{lead.name}}"}</code> oder <code>{"{{video.meeting_url}}"}</code> definieren und in beliebigen Phasenwechsel-Triggern verwenden.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="audit-log">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> Audit-Log: Was wird protokolliert und was tun, wenn ich nichts sehe?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Unter <Link to="/admin/audit" className="underline">Administration → Audit-Log</Link> protokolliert die App alle Änderungen an Leads, Kontakten, Konten, Rollen, Telefonie- und Mail-Einstellungen – mit Nutzer, Zeitpunkt (MESZ) und Vorher/Nachher-Werten als JSON.</p>
                <p><strong>Typische Stolpersteine:</strong></p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><em>„Ich sehe gar nichts"</em> – Nur Mitglieder mit Recht <code>view_audit</code> oder <code>all</code> sehen Einträge. Bitte einen Admin, dir die Rolle <em>Auditor</em> oder <em>Super Admin</em> zuzuweisen.</li>
                  <li><em>„Ein erwartetes Ereignis fehlt"</em> – Nicht jedes UI-Klick erzeugt ein Audit-Ereignis; protokolliert werden nur DB-Änderungen über die Audit-Trigger. Reine Lesezugriffe und temporäre Filter werden nicht erfasst.</li>
                  <li><em>„JSON ist riesig"</em> – old/new sind komplette Zeilen-Snapshots. Nutze die Suche im Browser (Strg+F) nach Feldnamen wie <code>stage_id</code> oder <code>assigned_setter_id</code>.</li>
                </ul>
                <p>Für blockierte Anrufe gibt es das spezialisierte Log <Link to="/admin/call-blocks" className="underline">Blockierte Anrufe</Link>.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="call-blocks">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><FileWarning className="h-4 w-4 text-primary" /> Blockierte Anrufe: Warum werden Calls gestoppt und wie behebe ich das?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Unter <Link to="/admin/call-blocks" className="underline">Administration → Blockierte Anrufe</Link> erscheint jeder Call-Versuch, der wegen einer fehlenden oder noch inaktiven Telefonie-API blockiert wurde – mit Zeitpunkt, Grund-Badge, zentraler Nummer, API-Status und Seite.</p>
                <p><strong>Häufigster Grund <code>central_pending_api</code>:</strong> Es ist eine zentrale Org-Nummer hinterlegt, aber die Telefonie-Anbindung (Twilio/Sipgate/Placetel) ist noch nicht aktiviert oder die Zugangsdaten sind falsch. So behebst du es:</p>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Öffne <Link to="/admin/telephony" className="underline">Administration → Telefonie</Link>.</li>
                  <li>Aktiviere den passenden Anbieter und hinterlege API-Key/Secret.</li>
                  <li>Setze <em>„Zentrale Nummer aktiv"</em> auf an.</li>
                  <li>Lade die App neu – der Toggle in Lead-Listen wird blau statt gelb.</li>
                </ol>
                <p><strong>Was sehe ich, wenn ich nicht Admin bin?</strong> Mit Audit-Recht siehst du alle Org-Mitglieder, sonst nur eigene Versuche – das ist beabsichtigt.</p>
                <p><strong>Auf Mobil:</strong> Die Tabelle wird zur Karten-Liste mit kompaktem Grund-Badge und Zeitstempel.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="perf-monitor">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Gauge className="h-4 w-4 text-primary" /> Performance-Monitor: Was bedeuten die Werte und wann muss ich reagieren?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Unter <Link to="/admin/perf" className="underline">Administration → Performance-Monitor</Link> misst die App pro Page Render-Zeiten und wie oft die Label/Beschreibungs-Berechnung läuft. Die Werte sind <strong>nur lokal</strong> in deinem Browser – keine personenbezogenen Daten werden gesendet.</p>
                <p><strong>Spalten:</strong></p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>N</strong> – Anzahl beobachteter Renders.</li>
                  <li><strong>Ø ms / p95 ms / Letztes ms</strong> – Render-Zeiten. Werte unter 30 ms sind unauffällig.</li>
                  <li><strong>Label-Berechnungen</strong> – sollte pro Seitenwechsel um genau 1 steigen. Steigt sie wild, ist die Memoization gebrochen → bitte einen Bug melden.</li>
                </ul>
                <p><strong>Typische Nutzerfehler:</strong></p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><em>„Tabelle ist leer"</em> – Du musst erst in einen Admin- oder Analytics-Bereich navigieren, damit Messwerte entstehen.</li>
                  <li><em>„Werte sind nach Reload weg"</em> – das ist Absicht. Nutze <em>Zurücksetzen</em>, um vor einer Test-Session sauber zu starten.</li>
                  <li><em>„Auf Mobil keine Tabelle"</em> – auf {`<`}640px ersetzen kompakte Karten die Tabelle, die KPIs bleiben oben sichtbar.</li>
                </ul>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="device-pairing">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-primary" /> Wie koppele ich Smartphone oder Headset?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Unter <Link to="/devices" className="underline">Profil → Geräte</Link> startest du eine Pairing-Session und scannst auf dem zweiten Gerät den QR-Code (oder gibst den 6-stelligen Code unter <code>/mobile/pair</code> ein). Der Pairing-Code läuft nach 10 Minuten ab.</p>
                <p>Pro Nutzer sind maximal 3 aktive Geräte erlaubt. Du oder ein Admin (mit <code>manage_users</code>-Recht) kann ein Gerät jederzeit deaktivieren oder vollständig entziehen.</p>
                <p><strong>Wenn das Pairing fehlschlägt:</strong> Code abgelaufen → neu erzeugen. Falsches Konto am zweiten Gerät → ausloggen und mit derselben E-Mail wie am ersten Gerät anmelden. Limit erreicht → ein älteres Gerät unter <em>Profil → Geräte</em> entfernen.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="video-integrations">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Video className="h-4 w-4 text-primary" /> Video-Dienste: Verbinden, Default setzen, Token-Probleme</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Unter <Link to="/profile/video-integrations" className="underline">Profil → Video-Dienste</Link> startest du den OAuth-Flow für Zoom oder Google Meet. Refresh-Tokens werden serverseitig automatisch erneuert (Cron-Hook „Refresh video tokens") – du musst dich also nicht regelmäßig neu autorisieren.</p>
                <p>Wenn mehrere Anbieter verbunden sind, markierst du einen als <strong>Default</strong>. Dieser wird in Phasen-Automationen für Termin-Links verwendet.</p>
                <p><strong>Typische Probleme:</strong></p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><em>„Verbindung zeigt rot/abgelaufen"</em> – Refresh-Token wurde am Provider widerrufen (z. B. Passwort-Reset). Trenne die Integration und verbinde sie neu.</li>
                  <li><em>„Termin enthält keinen Meeting-Link"</em> – kein Default-Anbieter gesetzt oder die Phasen-Automation nutzt eine Vorlage ohne <code>{"{{video.meeting_url}}"}</code>-Platzhalter.</li>
                  <li><em>„Pop-up wird blockiert"</em> – OAuth braucht ein Pop-up. Erlaube Pop-ups für die App-Domain und starte erneut.</li>
                  <li><em>„Falscher Account verbunden"</em> – am Provider abmelden, dann den Connect-Button erneut klicken.</li>
                </ul>
                <p>Org-weite Anbindungen (z. B. zentrales Konto für Sales) richtet ein Admin unter <Link to="/admin/video-integrations" className="underline">Administration → Video-Integrationen</Link> ein.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="product-tour">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> Produkt-Tour: Erscheinen, Spotlight, erneut starten</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Die Produkt-Tour erscheint einmalig nach dem ersten Login nach einem größeren Release und stellt in 6 Schritten Power-Dialer, zentrale Telefonie, Audit-Log, Performance-Monitor und Hilfe vor. Status pro Nutzer: <em>pending → started → completed/skipped</em>.</p>
                <p><strong>Spotlight-Verhalten:</strong> Wenn das Ziel-Element (z. B. Power-Dialer in der Sidebar) sichtbar ist, dimmt die App den Hintergrund und zeichnet einen leuchtenden Rahmen um das Element. Ist die Sidebar eingeklappt oder das Element nicht im Viewport, fällt sie automatisch auf das zentrierte Modal zurück – auf Mobil als Bottom-Sheet.</p>
                <p><strong>Tour erneut starten:</strong> Im <Link to="/profile" className="underline">Profil-Header</Link> findest du den Button „Tour erneut starten". Er setzt deinen Status auf <em>pending</em> und öffnet die Tour sofort wieder.</p>
                <p><strong>Typische Stolpersteine:</strong></p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><em>„Tour kommt nicht"</em> – du hast sie bereits abgeschlossen/übersprungen. Nutze den Reset-Button im Profil.</li>
                  <li><em>„Spotlight ist auf der falschen Stelle"</em> – Sidebar wurde während der Tour ein-/ausgeklappt. Klick auf <em>Weiter</em> und <em>Zurück</em> aktualisiert die Position; alternativ Tour neu starten.</li>
                  <li><em>„Tour kommt jedes Mal"</em> – sollte nicht passieren. Falls doch, prüfe, ob Drittanbieter-Cookies blockiert sind und ob die Server-Function <code>setFeatureTourStatus</code> in den Logs Fehler wirft.</li>
                </ul>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="voicemail-drop">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><PhoneCall className="h-4 w-4 text-primary" /> Voicemail-Drop: Wie spiele ich eine vordefinierte Mailbox-Nachricht ab?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p><strong>Einrichten:</strong> Unter <Link to="/admin/fonio" className="underline">Administration → KI-Voice-Agent</Link> findest du den Block „Voicemail-Drop". Trage entweder eine direkte URL zu einer fertig aufgenommenen MP3/WAV-Datei ein (klingt am natürlichsten) <em>oder</em> einen Text, den der KI-Voice-Agent per Sprachsynthese vorliest. Speichern.</p>
                <p><strong>Nutzen:</strong> Im Modul „Power Dialer" wählst du nach einem Anruf das Ergebnis <em>Mailbox</em> oder <em>Nicht erreichbar</em>. Über dem Speichern-Button erscheint dann die Schaltfläche <em>„Voicemail-Drop senden"</em>. Ein Klick spielt deine Nachricht ab — du musst selbst nichts mehr aufsprechen und sparst pro Call 20–30 Sekunden.</p>
                <p><strong>Wann sinnvoll?</strong> Bei kalter Power-Dialer-Reaktivierung, wo viele Mailboxen anschlagen. Eine konsistente, professionell formulierte Nachricht erhöht die Rückrufquote messbar.</p>
                <p><strong>Voraussetzungen:</strong> KI-Voice-Agent ist aktiv, Voicemail-Funktion ist eingeschaltet, und mindestens Audio-URL oder Text ist hinterlegt. Sonst erscheint ein Fehler-Toast mit Hinweis.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="best-time-heatmap">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /> Beste Anrufzeiten: Was zeigt die Heatmap im Power-Dialer-Reporting?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Im Reporting-Tab des Power-Dialer-Bereichs erscheint eine 7×24-Heatmap (Mo–So × 0–23 Uhr). Jede Zelle zählt, wie oft ein Lead in diesem Wochentag/Stunden-Slot in den letzten <strong>90 Tagen erfolgreich erreicht</strong> wurde. Dunkler = höhere Trefferquote.</p>
                <p><strong>So nutzt du sie:</strong> Erkennst du z. B. ein dunkles Cluster bei Di–Do 10–12 Uhr und Mi–Do 17–19 Uhr, hinterleg diese Zeitfenster in deinen Kampagnen unter <em>Bestzeit-Start/Ende</em> – der Power-Dialer plant Folgeversuche dann automatisch in diesen Slots.</p>
                <p><strong>Datenquelle:</strong> Tabelle <code>outreach_lead_call_times</code>, gefüllt automatisch bei jedem positiven Outcome. Keine Aktion deinerseits nötig – die Heatmap aktualisiert sich live.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="bulk-actions">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-primary" /> Kampagnen-Detail: Wie bearbeite ich mehrere Kontakte auf einmal?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>In der Detailansicht einer Power-Dialer-Kampagne gibt es links neben jedem Kontakt eine Checkbox plus „Alle auswählen" oben. Sobald mindestens ein Kontakt markiert ist, erscheint eine sticky Aktionsleiste mit drei Funktionen:</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Reaktivieren</strong> — setzt die Kontakte zurück in die Anrufliste (Status <em>pending</em>, nächster Versuch unmittelbar).</li>
                  <li><strong>Überspringen</strong> — nimmt sie aus dem aktuellen Kampagnenlauf (Status <em>skipped</em>); sie zählen nicht mehr als „fällig".</li>
                  <li><strong>Entfernen</strong> — löscht die Verknüpfung zur Kampagne endgültig (der Lead selbst bleibt erhalten). Mit Sicherheits-Bestätigung.</li>
                </ul>
                <p>Spart Klicks bei Pflege großer Kampagnen — etwa „alle Mailbox-Treffer der letzten Woche reaktivieren" in einem Rutsch.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="realtime-sync">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><Zap className="h-4 w-4 text-primary" /> Power-Dialer: Warum ändert sich die Anrufliste plötzlich?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Der Power-Dialer hört seit dem letzten Release in Echtzeit auf Änderungen an Kampagnen-Kontakten und Deals. Sobald ein Kollege einen Lead reaktiviert, einen Outcome speichert oder ein Deal in eine andere Phase wechselt, erscheint die Aktualisierung bei dir <strong>ohne Reload</strong> in der Queue.</p>
                <p>Praktisch z. B. im Team-Setting: zwei Setter teilen sich eine Liste, ohne sich gegenseitig in die Quere zu kommen — Doppelanrufe werden vermieden.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="script-ab">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary" /> Skript-Versionen vergleichen: Welche Variante performt besser?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Unter <Link to="/admin/scripts/analytics" className="underline">Administration → Live-Skripte → Auswertung</Link> findest du pro Skript einen <strong>A/B-Vergleich der Versionen</strong> mit Win-Rate, Anzahl Runs, Deals, durchschnittlicher Sektionsdauer und Auto- vs. Manuell-Jumps.</p>
                <p>Veröffentliche eine neue Skript-Version (z. B. anderer Opener), lass beide ein paar Wochen parallel laufen — die Tabelle zeigt dir, welche Version objektiv mehr Termine bringt. Zusätzlich gibt es Coach-Heatmap und Tagesverlauf der Live-Coach-Tipps zur Tiefen-Diagnose.</p>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="changelog">
              <AccordionTrigger className="text-left text-sm font-medium">
                <span className="flex items-center gap-2"><History className="h-4 w-4 text-primary" /> Wo sehe ich, was sich zuletzt geändert hat?</span>
              </AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground space-y-2">
                <p>Im <Link to="/profile?tab=changelog" className="underline">Changelog</Link> – chronologisch nach Versionen, mit Kategorie (Feature, Verbesserung, Fix), Datum/Uhrzeit in MESZ und einer kurzen Beschreibung des Nutzens.</p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </Card>
      </section>
    </div>
  );
}
