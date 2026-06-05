// AppSidebar — Navigation der App.
// Ziel: maximal einfach, vorhersehbar und barrierearm (autismusfreundlich).
// Vorher: 5 Gruppen mit überlappenden Reitern; vor allem 4 Sparring-Sub-Items.
// Jetzt – klar nach Zweck gruppiert:
//   • ARBEITEN          — Kern-CRM für den Alltag (Dashboard, Leads, Pipeline, Aufgaben, Termine, Suche)
//   • MODULE            — eigenständige Zusatz-Module, jedes mit klarem Zweck
//                         (Power Dialer, Call-Coach, Sparring, Automationen, Marketing-Analytics)
//   • AUSWERTUNG        — Steuerung & Reporting (Controlling, Reporting)
//   • Konto             — Administration, Mein Profil
// Jedes Modul-Item bekommt ein "Modul"-Badge, damit sofort sichtbar ist,
// was Kernfunktion und was Zusatzmodul ist.
import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard, Users, KanbanSquare, CheckSquare, BarChart3, LineChart,
  Calendar, Search, LogOut, PhoneCall, TrendingUp,
  Headphones, UserCircle, Settings, Zap, ChevronDown, Sparkles,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { APP_VERSION } from "@/lib/version";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";

import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "./NotificationBell";
import { Badge } from "@/components/ui/badge";
import { useOpenFeedbackCount } from "@/hooks/useOpenFeedbackCount";
import { useIsDemoUser } from "@/hooks/useIsDemoUser";
import { useInstanceName } from "@/hooks/useInstanceName";
import { useModuleEnabled } from "@/hooks/useModuleEnabled";
import { useOrgAddons, tierLabel, type AddonKey } from "@/hooks/useOrgAddons";

type Item = {
  title: string;
  url: string;
  icon: any;
  desc: string;
  module?: boolean;
  /** Add-on-Keys, deren aktiver Tarif als Badge angezeigt wird.
   *  Leer/undefined ⇒ Modul ist inklusive (kein buchbarer Tarif). */
  addonKeys?: AddonKey[];
};

const groups: { label: string; defaultOpen?: boolean; items: Item[] }[] = [
  {
    label: "ARBEITEN",
    defaultOpen: true,
    items: [
      { title: "Dashboard",  url: "/",             icon: LayoutDashboard, desc: "Überblick über deinen Tag, offene Aufgaben und wichtige Zahlen." },
      { title: "Leads",      url: "/leads",        icon: Users,           desc: "Alle Leads deiner Organisation – mit Filter, Notizen und Aktivitäten." },
      { title: "Pipeline",   url: "/pipeline",     icon: KanbanSquare,    desc: "Visuelle Verkaufspipeline – Leads per Drag & Drop durch die Phasen ziehen." },
      { title: "Aufgaben",   url: "/tasks",        icon: CheckSquare,     desc: "Deine offenen To-dos und Wiedervorlagen, fällig nach Datum sortiert." },
      { title: "Termine",    url: "/appointments", icon: Calendar,        desc: "Anstehende Beratungs- und Abschlusstermine inkl. Calendly-Sync." },
      { title: "Suche",      url: "/search",       icon: Search,          desc: "Schnellsuche über Leads, Fälle, Termine und Notizen." },
    ],
  },
  {
    label: "MODULE",
    defaultOpen: true,
    items: [
      { title: "Power Dialer",        url: "/power-dialer", icon: PhoneCall,  module: true, desc: "Modul · Telefonie. Menschliche Anrufe, KI-Voice-Agent-Kampagnen und Manager-Übersicht in einem Modul." },
      { title: "Call-Coach",          url: "/calls",        icon: Headphones, module: true, addonKeys: ["live_call_coach", "offline_coaching", "call_intelligence"], desc: "Modul · KI-Live-Coach. Live-Hinweise im Gespräch plus Aufzeichnung, Transkript und Auswertung jedes Anrufs." },
      { title: "Sparring",            url: "/sparring",     icon: Sparkles,   module: true, desc: "Modul · KI-Training. Voice-Sparring, Einwand-Drill, Auswertung und Coach-Dashboard – als Reiter im Modul." },
      { title: "Automationen",        url: "/automations",  icon: Zap,        module: true, desc: "Modul · Workflows. E-Mails, Tasks und Videocall-Links automatisch beim Phasenwechsel auslösen." },
      { title: "Marketing-Analytics", url: "/analytics",    icon: TrendingUp, module: true, addonKeys: ["marketing_analytics"], desc: "Modul · Marketing. Kampagnen-Performance, Funnel und Kosten aus Meta, Google Ads & LinkedIn." },
    ],
  },
  {
    label: "AUSWERTUNG",
    defaultOpen: true,
    items: [
      { title: "Controlling",      url: "/controlling",      icon: BarChart3,  desc: "Tägliche Steuerung: Aktivitäten, Conversion und Setter/Closer-Leistung." },
      { title: "Reporting",        url: "/reporting",        icon: LineChart,  desc: "Auswertungen über Zeiträume, Teams und Kampagnen." },
      { title: "Zahlungs-Forecast",url: "/payment-forecast", icon: TrendingUp, desc: "Zahlungseingänge aus allen Aufträgen, nach Fälligkeits-Monat. Geplant, bezahlt, offen, überfällig." },
    ],
  },
];

const NAV_OPEN_KEY = "nav:open-groups";

function loadOpenState(): Record<string, boolean> {
  if (typeof localStorage === "undefined") return {};
  try { return JSON.parse(localStorage.getItem(NAV_OPEN_KEY) ?? "{}"); } catch { return {}; }
}

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { user, membership, signOut } = useAuth();
  const isDemo = useIsDemoUser();
  const openFeedback = useOpenFeedbackCount();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const isActive = (u: string) => u === "/" ? path === "/" : path.startsWith(u);
  const { instanceName, instanceSubtitle } = useInstanceName();
  const { enabled: sparringEnabled } = useModuleEnabled("sparring");
  const { activeTier } = useOrgAddons();

  const visibleGroups = groups.map((g) => ({
    ...g,
    items: g.items.filter((i) => sparringEnabled || !i.url.startsWith("/sparring")),
  }));

  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => {
    const stored = loadOpenState();
    const initial: Record<string, boolean> = {};
    for (const g of groups) {
      initial[g.label] = stored[g.label] ?? g.defaultOpen ?? true;
    }
    return initial;
  });
  const toggleGroup = (label: string) => {
    setOpenMap((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      try { localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border p-4 pt-[max(1rem,env(safe-area-inset-top))] overflow-hidden">
        {!collapsed && (
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="font-bold text-base text-sidebar-foreground leading-tight truncate" title={instanceName}>
                {instanceName ?? "Dealmaker CRM"}
              </div>
              {instanceSubtitle && instanceSubtitle.trim().toLowerCase() !== (instanceName ?? "").trim().toLowerCase() && (
                <div className="text-[10px] uppercase tracking-widest text-sidebar-foreground/50 truncate mt-0.5">
                  {instanceSubtitle}
                </div>
              )}
            </div>
            <NotificationBell />
          </div>
        )}
      </SidebarHeader>

      <SidebarContent>
        {visibleGroups.map((g) => {
          const hasActive = g.items.some((i) => isActive(i.url));
          const open = collapsed ? true : (hasActive || openMap[g.label]);
          return (
            <SidebarGroup key={g.label}>
              {!collapsed && (
                <SidebarGroupLabel asChild>
                  <button
                    type="button"
                    onClick={() => toggleGroup(g.label)}
                    className="flex w-full items-center justify-between hover:text-sidebar-foreground/90"
                  >
                    <span>{g.label}</span>
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "" : "-rotate-90"}`} />
                  </button>
                </SidebarGroupLabel>
              )}
              {open && (
                <SidebarGroupContent>
                  <SidebarMenu>
                    {g.items.map((i) => {
                      const tourSlug =
                        i.url === "/power-dialer" ? "sidebar-power-dialer" :
                        i.url === "/profile" ? "sidebar-profile" : undefined;
                      // Tarif-Badge: zeigt gebuchten Tier-Namen oder "Nachbuchen".
                      // Module ohne Add-on-Keys gelten als "Inklusive".
                      let badge: ReactNode = null;
                      if (i.module && !collapsed) {
                        if (!i.addonKeys || i.addonKeys.length === 0) {
                          badge = (
                            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-sidebar-accent/60 text-sidebar-foreground/70">
                              Inklusive
                            </span>
                          );
                        } else {
                          const tier = activeTier(i.addonKeys);
                          badge = tier ? (
                            <span
                              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary/15 text-primary"
                              title={`Gebuchter Tarif: ${tierLabel(tier)}`}
                            >
                              {tierLabel(tier)}
                            </span>
                          ) : (
                            <Link
                              to="/pricing"
                              className="absolute right-2 top-1/2 -translate-y-1/2 z-10 text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 dark:text-amber-300"
                              title="Modul ist nicht gebucht – jetzt Tarif wählen und nachbuchen."
                              onClick={(e) => e.stopPropagation()}
                            >
                              Nachbuchen
                            </Link>
                          );
                        }
                      }
                      return (
                        <SidebarMenuItem key={i.url} data-tour={tourSlug}>
                          <SidebarMenuButton asChild isActive={isActive(i.url)} tooltip={`${i.title} – ${i.desc}`}>
                            <Link to={i.url}>
                              <i.icon className="h-4 w-4" />
                              <span className="flex-1 truncate">{i.title}</span>
                            </Link>
                          </SidebarMenuButton>
                          {badge}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              )}
            </SidebarGroup>
          );
        })}

        {/* Verwaltung & Persönlich */}
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {!isDemo && (
                <SidebarMenuItem data-tour="sidebar-admin">
                  <SidebarMenuButton
                    asChild
                    isActive={isActive("/admin")}
                    tooltip={openFeedback > 0
                      ? `Administration – ${openFeedback} offenes Feedback wartet auf Bearbeitung.`
                      : "Administration – Benutzer, Telefonie, Integrationen, Skalen & Betrieb."}
                  >
                    <Link
                      to="/admin"
                      title={openFeedback > 0 ? `${openFeedback} offenes Feedback` : undefined}
                    >
                      <Settings className="h-4 w-4" />
                      <span className="flex-1">Administration</span>
                      {openFeedback > 0 && (
                        <Badge
                          variant="destructive"
                          className="ml-auto h-5 px-1.5 text-[10px]"
                          title={`${openFeedback} offenes Feedback`}
                        >
                          {openFeedback}
                        </Badge>
                      )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              <SidebarMenuItem data-tour="sidebar-profile">
                <SidebarMenuButton asChild isActive={isActive("/profile")} tooltip="Mein Profil – Konto, Verbindungen, Tarif, Hilfe & Updates.">
                  <Link to="/profile">
                    <UserCircle className="h-4 w-4" />
                    <span>Mein Profil</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {!collapsed && (
          <div className="text-xs text-sidebar-foreground/70 mb-2 truncate">
            <div className="font-medium text-sidebar-foreground truncate">{user?.email}</div>
            <div className="truncate flex items-center justify-between gap-2">
              <span className="truncate">{membership?.role_name ?? "Kein Zugriff"}</span>
              <span className="text-[10px] uppercase tracking-wider text-sidebar-foreground/50 shrink-0">v{APP_VERSION}</span>
            </div>
            <Link
              to="/legal-notices"
              className="mt-1 inline-block text-[10px] text-sidebar-foreground/50 hover:text-sidebar-foreground/80 underline-offset-2 hover:underline"
              title="Rechtliche Hinweise & Open-Source-Lizenzen"
            >
              Rechtliche Hinweise
            </Link>
          </div>
        )}
        <Button variant="ghost" size="sm" className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent" onClick={signOut}>
          <LogOut className="h-4 w-4 mr-2" /> {!collapsed && "Abmelden"}
        </Button>
      </SidebarFooter>
    </Sidebar>
  );
}
