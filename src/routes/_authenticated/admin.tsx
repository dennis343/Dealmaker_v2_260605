import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  Users, Activity, FileText, Target, Calendar, Rocket, Phone, ListPlus, Bug,
  Home, UsersRound, Webhook, ShieldCheck, ChevronDown, Menu, PhoneCall, CreditCard, ScrollText, Building2,
  Headphones, Plug, Wrench, Megaphone, Sparkles,
} from "lucide-react";
import { useOpenFeedbackCount } from "@/hooks/useOpenFeedbackCount";
import { useAuth } from "@/lib/auth";
import { bumpLabelCompute, recordRender } from "@/lib/perf-monitor";

export const Route = createFileRoute("/_authenticated/admin")({ component: AdminLayout });

type Item = {
  url: string;
  label: string;
  icon: any;
  desc: string;
  exact?: boolean;
  badge?: "feedback";
  superAdminOnly?: boolean;
  children?: Item[];
};

const clusters: { label: string; items: Item[] }[] = [
  {
    label: "Start",
    items: [
      { url: "/admin", label: "Übersicht", icon: Home, exact: true, desc: "Live-Status, registrierte Nutzer, aktive Geräte." },
    ],
  },
  {
    label: "Organisation",
    items: [
      { url: "/admin/organization", label: "Organisations-Profil", icon: Building2, superAdminOnly: true, desc: "Branche, Hauptthema, Tonalität, Absender & KI-Schalter — nur für Super Admins." },
      { url: "/admin/instance", label: "Instanz-Konfiguration", icon: Sparkles, superAdminOnly: true, desc: "Branding, Pipeline, KI-Prompts, Lead-Felder und Module dieser Instanz." },
      { url: "/admin/ai-settings", label: "KI-Modelle & Keys", icon: Sparkles, superAdminOnly: true, desc: "Modus pro KI-Modul (DSGVO/Balanced/Performance), API-Keys und Kosten-Übersicht." },
      { url: "/admin/users", label: "Benutzer, Rollen & Geräte", icon: Users, desc: "Benutzer freischalten, Rollen vergeben, Warteliste & gekoppelte Geräte verwalten." },
      { url: "/admin/teams", label: "Teams", icon: UsersRound, desc: "Teams (Setter, Closer, Backoffice) mit Mitgliedern definieren." },
      { url: "/admin/scripts", label: "Live-Skripte", icon: ScrollText, desc: "Setting-/Closing-Skripte für die gesamte Organisation pflegen und Rollen/Nutzern freigeben." },
      { url: "/admin/billing", label: "Tarif & Add-ons", icon: CreditCard, desc: "Aktuellen Tarif und Add-ons der Organisation einsehen und ändern." },
    ],
  },
  {
    label: "Leads & Daten",
    items: [
      { url: "/admin/fields", label: "Felder (Leads)", icon: ListPlus, desc: "Eigene Felder für Leads anlegen und für Formulare freigeben." },
      { url: "/admin/scoring", label: "Lead Scoring", icon: Target, desc: "Regeln, nach denen Leads automatisch bewertet werden." },
      { url: "/admin/scales", label: "Bewertungs-Skalen", icon: Target, desc: "Was bedeutet welcher Wert? Bänder für Lead-Score, Termin-Quoten, Coaching-Wirkung etc. festlegen (rot/grau/blau/grün)." },
      { url: "/admin/data-portal", label: "Daten-Portal (Import/Export)", icon: FileText, superAdminOnly: true, desc: "Stammdaten aus CSV/XLSX/JSON importieren – mit Spalten-Mapping, Merge-Strategien und Duplikat-Regeln. Voll-Export pro Entität als CSV/XLSX." },
    ],
  },
  {
    label: "Telefonie & Calls",
    items: [
      {
        url: "/admin/telephony",
        label: "Telefonie & Calls",
        icon: PhoneCall,
        desc: "Telefonanlage, Call-Coach, Coaching, Aufnahme-Regeln und virtueller Agent.",
        children: [
          { url: "/admin/telephony", label: "Konfiguration", icon: Phone, desc: "Anbindung der Telefonanlage und Rufnummern für Power Dialer." },
          { url: "/admin/call-intelligence", label: "Live Coach Einstellungen", icon: Headphones, desc: "Live-Gesprächsradar, Coaching-Report, Playbooks, Wissensbasis und Genehmigungs-Queue." },
          { url: "/admin/calls", label: "Aufnahme-Regeln", icon: FileText, desc: "Wann wird aufgezeichnet, wann ist Einwilligung Pflicht." },
          { url: "/admin/telephony-calls", label: "Anruf-Audit", icon: Activity, desc: "Alle über die API geführten Anrufe und eingegangenen Webhook-Events." },
          { url: "/admin/telephony-health", label: "Healthcheck", icon: Activity, desc: "Status, Webhook-Erreichbarkeit, Event-Aufkommen und Codec-/ALG-Checkliste." },
          { url: "/admin/call-blocks", label: "Anruf-Probleme", icon: PhoneCall, desc: "Anrufe, die wegen fehlender oder inaktiver Telefonie-API nicht starten konnten." },
          { url: "/admin/fonio", label: "KI-Voice-Agent", icon: Phone, desc: "KI-Agent für Outbound, Inbound und Voicemail." },
          { url: "/admin/outreach", label: "Outreach-Konfiguration", icon: Megaphone, desc: "Smart Dialing, Retry-Standards und No-Show-Reaktivierung für alle Kampagnen." },
        ],
      },
    ],
  },
  {
    label: "Integrationen",
    items: [
      {
        url: "/admin/integrations",
        label: "Integrationen",
        icon: Plug,
        desc: "Calendly, API & Webhooks, Marketing- und Video-Dienste.",
        children: [
          { url: "/admin/calendly", label: "Calendly", icon: Calendar, desc: "Terminbuchungen aus Calendly automatisch in die Pipeline übernehmen." },
          { url: "/admin/api", label: "API & Webhooks", icon: Webhook, desc: "API-Schlüssel, eingehende Webhooks und Lead-Quellen." },
          { url: "/admin/marketing-integrations", label: "Marketing-Integrationen", icon: Webhook, desc: "Meta CAPI, GA4, Google Ads & LinkedIn – Schlüssel und Webhook-Token." },
          { url: "/admin/ga4-mapping", label: "GA4 Pipeline-Mapping", icon: Webhook, desc: "Pipeline-Stufen auf GA4-Events mappen (generate_lead, qualify_lead, close_convert) für präzises Smart Bidding." },
          { url: "/admin/video-integrations", label: "Video-Dienste", icon: Webhook, desc: "Übersicht aller Zoom-/Google-Meet-Verbindungen der Nutzer (read-only)." },
        ],
      },
    ],
  },
  {
    label: "Datenschutz",
    items: [
      { url: "/admin/dsgvo", label: "Datenschutz (DSGVO)", icon: ShieldCheck, desc: "Auskunfts- und Löschanträge, Einwilligungs-Log und Aufbewahrungs-Regeln." },
    ],
  },
  {
    label: "Betrieb",
    items: [
      {
        url: "/admin/operations",
        label: "Betrieb",
        icon: Wrench,
        desc: "Audit, Module, Performance, Bugs/Feedback und Updates.",
        children: [
          { url: "/admin/audit", label: "Audit-Logs", icon: ShieldCheck, desc: "Sicherheits- und Änderungsprotokoll – wer hat wann was getan." },
          { url: "/admin/company-context-logs", label: "Website-Recherchen", icon: ShieldCheck, desc: "Audit aller serverseitig abgerufenen Unternehmenswebsites — Datenherkunft für KI-Kontexte." },
          { url: "/admin/modules", label: "Modulüberwachung", icon: Activity, desc: "Status einzelner App-Bereiche und Hintergrund-Jobs." },
          { url: "/admin/perf", label: "Performance-Monitor", icon: Activity, desc: "Render-Zeiten von Admin und Analytics sowie Häufigkeit der Label-Berechnungen." },
          { url: "/admin/feedback", label: "Bugs & Feedback", icon: Bug, badge: "feedback", desc: "Fehlermeldungen und Verbesserungsvorschläge der Nutzer." },
          { url: "/admin/deploy", label: "Updates & Versionen", icon: Rocket, desc: "Versionen veröffentlichen und Bereitstellung steuern." },
          { url: "/admin/terminology-audit", label: "Terminologie-Audit", icon: ShieldCheck, desc: "Automatische Prüfung der Oberfläche auf veraltete Bezeichnungen (z. B. alte Modul-Namen)." },
        ],
      },
    ],
  },
];

function isItemActive(path: string, item: Item): boolean {
  if (item.exact) return path === item.url;
  if (item.url === "/admin") return path === "/admin";
  if (path === item.url || path.startsWith(item.url + "/")) return true;
  if (item.children?.some(c => isItemActive(path, c))) return true;
  return false;
}

function currentPageMeta(path: string): { label: string; desc: string | null } {
  for (const c of clusters) {
    for (const i of c.items) {
      if (i.children) {
        const child = i.children.find(ch => isItemActive(path, ch));
        if (child) return { label: `${i.label} · ${child.label}`, desc: child.desc };
      }
      if (isItemActive(path, i)) return { label: i.label, desc: i.desc };
    }
  }
  return { label: "Administration", desc: null };
}

function NavList({ path, openFeedback, isSuperAdmin, onNavigate }: { path: string; openFeedback: number; isSuperAdmin: boolean; onNavigate?: () => void }) {
  return (
    <nav className="space-y-5">
      {clusters.map((c) => {
        const items = c.items.filter((i) => !i.superAdminOnly || isSuperAdmin);
        if (!items.length) return null;
        const hideClusterHeader =
          items.length === 1 && !!items[0].children?.length && items[0].label === c.label;
        return (
          <div key={c.label}>
            {!hideClusterHeader && (
              <div className="px-3 mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {c.label}
              </div>
            )}
            <div className="space-y-0.5">
              {items.map((i) => (
                <NavEntry key={`${c.label}-${i.url}-${i.label}`} item={i} path={path} openFeedback={openFeedback} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function NavEntry({ item, path, openFeedback, onNavigate, depth = 0 }: { item: Item; path: string; openFeedback: number; onNavigate?: () => void; depth?: number }) {
  const active = isItemActive(path, item);
  const hasChildren = !!item.children?.length;
  const groupActive = active && hasChildren;
  const [open, setOpen] = useState(groupActive);

  useEffect(() => {
    if (groupActive) setOpen(true);
  }, [groupActive]);

  if (hasChildren) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          title={item.desc}
          className={`flex w-full items-center gap-2 px-3 py-1.5 text-sm rounded-md ${groupActive ? "bg-muted" : "hover:bg-muted"}`}
        >
          <item.icon className="h-4 w-4 shrink-0" />
          <span className="flex-1 truncate text-left">{item.label}</span>
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div className="ml-3 mt-0.5 border-l border-border pl-2 space-y-0.5">
            {item.children!.map(child => (
              <NavEntry key={child.url + child.label} item={child} path={path} openFeedback={openFeedback} onNavigate={onNavigate} depth={depth + 1} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <Link
      to={item.url}
      title={item.desc}
      onClick={onNavigate}
      className={`flex items-center gap-2 px-3 py-1.5 text-sm rounded-md ${active ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      <span className="flex-1 truncate">{item.label}</span>
      {item.badge === "feedback" && openFeedback > 0 && (
        <Badge variant={active ? "secondary" : "destructive"} className="ml-auto h-5 px-1.5 text-[10px]">{openFeedback}</Badge>
      )}
    </Link>
  );
}

const ADMIN_PERMS = [
  "manage_users","manage_organization","manage_billing","manage_system_settings",
  "view_audit_logs","view_all_calls","manage_integrations","manage_modules",
];

function AdminLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const openFeedback = useOpenFeedbackCount();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { label: pageLabel, desc: pageDesc } = useMemo(() => {
    bumpLabelCompute(path);
    return currentPageMeta(path);
  }, [path]);
  const { hasPermission, membership, loading } = useAuth();
  const isDemo = membership?.role_name === "Demo-User";
  const isAdmin = useMemo(
    () => !isDemo && (ADMIN_PERMS.some(p => hasPermission(p)) || membership?.role_name === "Super Admin"),
    [hasPermission, membership, isDemo],
  );
  const isSuperAdmin = membership?.role_name === "Super Admin";

  // Render-Zeit messen (genau einmal pro Path-Wechsel) und im Perf-Monitor ablegen.
  const renderStart = useRef<number>(typeof performance !== "undefined" ? performance.now() : 0);
  useEffect(() => {
    if (typeof performance === "undefined" || !isAdmin) return;
    const ms = performance.now() - renderStart.current;
    recordRender({ path, renderMs: ms, surface: "admin" });
    renderStart.current = performance.now();
  }, [path, isAdmin]);

  if (loading) return null;
  if (!isAdmin) {
    return (
      <div className="p-6 max-w-xl">
        <h1 className="font-serif text-2xl mb-2">Kein Zugriff</h1>
        <p className="text-sm text-muted-foreground">
          {isDemo
            ? "Im Demo-Modus ist die Administration deaktiviert. Du kannst alle Anschauungs-Bereiche links in der Sidebar erkunden."
            : "Für die Administration ist eine Admin- oder Super-Admin-Rolle erforderlich. Bitte wenden Sie sich an Ihre Organisations-Administration."}
        </p>
        <Link to="/" className="inline-block mt-4 text-sm underline">Zurück zur Startseite</Link>
      </div>
    );
  }


  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl">
      <div className="mb-4 sm:mb-6">
        <h1 className="font-serif text-2xl sm:text-3xl">Administration</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl hidden sm:block">
          Zentrale Verwaltung der App: Nutzerzugänge, Stammdaten, Integrationen, Sicherheit und Betrieb.
        </p>
      </div>

      {/* Mobile Nav-Trigger */}
      <div className="lg:hidden mb-4 flex items-center gap-2 sticky top-0 bg-background/95 backdrop-blur-sm z-20 -mx-4 px-4 py-2 border-b">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2">
              <Menu className="h-4 w-4" /> Menü
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[300px] sm:w-[340px] overflow-y-auto">
            <SheetHeader className="mb-4">
              <SheetTitle>Administration</SheetTitle>
            </SheetHeader>
            <NavList path={path} openFeedback={openFeedback} isSuperAdmin={isSuperAdmin} onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="text-sm font-medium truncate flex-1">{pageLabel}</div>
      </div>

      <div className="grid lg:grid-cols-[260px_1fr] gap-6">
        <aside className="hidden lg:block">
          <NavList path={path} openFeedback={openFeedback} isSuperAdmin={isSuperAdmin} />
        </aside>
        <div className="min-w-0">
          {pageDesc && (
            <div className="hidden lg:block mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <strong className="text-foreground">{pageLabel}:</strong> {pageDesc}
            </div>
          )}
          <Outlet />
        </div>
      </div>
    </div>
  );
}
