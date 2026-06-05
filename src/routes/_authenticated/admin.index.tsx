// Admin-Übersicht — vorher: schlichte Willkommens-Karte mit Annahmen-Liste.
// Neu: 6 Themen-Kacheln als Einstieg in alle Admin-Bereiche.
// Die linke Detail-Navigation (admin.tsx) bleibt unverändert; die Kacheln
// liegen ZUSÄTZLICH auf der Übersichtsseite und bündeln verwandte Unterseiten.
import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Users, PhoneCall, Plug, Target, CreditCard, Wrench, ArrowRight,
} from "lucide-react";
import { useInstanceName } from "@/hooks/useInstanceName";

export const Route = createFileRoute("/_authenticated/admin/")({ component: AdminOverview });

const ADMIN_SECTIONS = [
  {
    icon: Users,
    iconBg: "bg-blue-50 dark:bg-blue-950/40",
    iconColor: "text-blue-600 dark:text-blue-400",
    title: "Team & Rollen",
    desc: "Benutzer einladen, Rollen vergeben, Teams und Geräte verwalten.",
    href: "/admin/users",
    items: ["Benutzer", "Rollen", "Teams", "Geräte"],
  },
  {
    icon: PhoneCall,
    iconBg: "bg-green-50 dark:bg-green-950/40",
    iconColor: "text-green-600 dark:text-green-400",
    title: "Telefonie & Power Dialer",
    desc: "Telefonanlage, KI-Voice-Agent, Outreach-Kampagnen und Aufnahme-Regeln.",
    href: "/admin/telephony",
    items: ["Konfiguration", "KI-Voice-Agent", "Power Dialer", "Aufnahme-Regeln"],
  },
  {
    icon: Plug,
    iconBg: "bg-purple-50 dark:bg-purple-950/40",
    iconColor: "text-purple-600 dark:text-purple-400",
    title: "Integrationen",
    desc: "Calendly, API-Schlüssel, Webhooks, Marketing- und Video-Dienste.",
    href: "/admin/api",
    items: ["Calendly", "API & Webhooks", "Marketing", "Video-Dienste"],
  },
  {
    icon: Target,
    iconBg: "bg-orange-50 dark:bg-orange-950/40",
    iconColor: "text-orange-600 dark:text-orange-400",
    title: "Lead-Einstellungen",
    desc: "Eigene Felder, Scoring-Regeln und organisationsweite Bewertungs-Skalen.",
    href: "/admin/fields",
    items: ["Felder (Leads)", "Lead Scoring", "Bewertungs-Skalen"],
  },
  {
    icon: CreditCard,
    iconBg: "bg-yellow-50 dark:bg-yellow-950/40",
    iconColor: "text-yellow-700 dark:text-yellow-400",
    title: "Tarif & Add-ons",
    desc: "Aktueller Plan, gebuchte Module und Zahlungshistorie der Organisation.",
    href: "/admin/billing",
    items: ["Tarif", "Add-ons"],
  },
  {
    icon: Wrench,
    iconBg: "bg-slate-100 dark:bg-slate-800/60",
    iconColor: "text-slate-600 dark:text-slate-300",
    title: "Betrieb",
    desc: "Audit-Logs, Modulüberwachung, Performance, Bugs und Versionen.",
    href: "/admin/modules",
    items: ["Audit-Logs", "Modulüberwachung", "Bugs & Feedback", "Updates & Versionen"],
  },
] as const;

function AdminOverview() {
  const { instanceName } = useInstanceName();
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl">Administration</h2>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Zentrale Verwaltung deiner {instanceName}-Instanz. Wähle einen Bereich oder nutze die linke Navigation für die Detail-Einstellungen.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {ADMIN_SECTIONS.map((s) => {
          const Icon = s.icon;
          return (
            <Link
              key={s.href}
              to={s.href}
              className="group block focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-2xl"
            >
              <Card className="p-5 h-full rounded-2xl border bg-card transition hover:shadow-md hover:-translate-y-0.5 flex flex-col gap-3">
                <div className="flex items-start justify-between">
                  <div className={`h-11 w-11 rounded-xl flex items-center justify-center transition ${s.iconBg}`}>
                    <Icon className={`h-5 w-5 ${s.iconColor}`} />
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground/60 group-hover:text-primary group-hover:translate-x-0.5 transition" />
                </div>
                <div>
                  <h3 className="font-medium text-base leading-tight">{s.title}</h3>
                  <p className="text-sm text-muted-foreground mt-1">{s.desc}</p>
                </div>
                <div className="flex flex-wrap gap-1 mt-auto pt-1">
                  {s.items.map((it) => (
                    <Badge key={it} variant="secondary" className="text-[10px] font-normal">
                      {it}
                    </Badge>
                  ))}
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
