// Schmale Quick-Action-Bar fürs Dashboard.
// Bewusst als Outline-Pills gestaltet (nicht primary), damit sie unter dem
// Hero-Header dezent bleibt und nicht mit dem Tagesziel konkurriert.
// Klicks führen direkt zu den jeweiligen Modulen, in denen die "Neu"-Dialoge
// bereits existieren — so vermeiden wir doppelte Dialog-Logik.
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { UserPlus, Phone, CheckSquare, Calendar } from "lucide-react";

const ACTIONS: { label: string; to: string; icon: any; title: string }[] = [
  { label: "Lead anlegen",    to: "/leads",        icon: UserPlus,   title: "Zur Lead-Liste — dort öffnet „Neuer Lead“ den Anlage-Dialog." },
  { label: "Anruf starten",   to: "/power-dialer", icon: Phone,      title: "Outreach-Modul mit Smart Dialing öffnen." },
  { label: "Aufgabe",         to: "/tasks",        icon: CheckSquare, title: "Aufgaben-Liste öffnen — dort lässt sich eine neue Aufgabe anlegen." },
  { label: "Termin",          to: "/appointments", icon: Calendar,   title: "Termin-Übersicht öffnen." },
];

export function DashboardQuickActions() {
  return (
    <div className="flex flex-wrap gap-2">
      {ACTIONS.map((a) => (
        <Button
          key={a.to}
          asChild
          variant="outline"
          size="sm"
          className="h-8 rounded-full text-xs"
          title={a.title}
        >
          <Link to={a.to}>
            <a.icon className="h-3.5 w-3.5 mr-1.5" />
            {a.label}
          </Link>
        </Button>
      ))}
    </div>
  );
}
