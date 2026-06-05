// Layout-Route für das Modul "Sparring".
// Bündelt die vier Sub-Funktionen (Voice-Sparring, Einwand-Drill, Drill-Analytics,
// Coach-Dashboard) hinter einer einzigen Sidebar-Position und zeigt sie als
// Tab-Navigation. Reduziert Sidebar-Rauschen und macht den Modul-Charakter klar.
//
// Hinweise:
// - Layout ohne eigenes Padding — die Unterseiten haben ihre eigenen Wrapper.
// - Auf der aktiven Voice-Session (/sparring/voice/...) werden Kopf & Tabs
//   ausgeblendet, damit der Sparring-Flow ungestört bleibt.
import { createFileRoute, Link, Outlet, useRouterState, redirect } from "@tanstack/react-router";
import { Sparkles, Dumbbell, BarChart3, Users } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sparring")({
  component: SparringLayout,
  beforeLoad: ({ location }) => {
    if (location.pathname === "/sparring") throw redirect({ to: "/sparring/new" });
  },
});

const TABS = [
  { url: "/sparring/new",       label: "Voice-Sparring",  icon: Sparkles,  desc: "Live-Sprach-Sparring mit KI-Persona starten." },
  { url: "/sparring/drill",     label: "Einwand-Drill",   icon: Dumbbell,  desc: "Einwand hören, antworten, KI bewertet." },
  { url: "/sparring/analytics", label: "Auswertung",      icon: BarChart3, desc: "Heatmap, Trend und Coaching-Hinweise." },
  { url: "/sparring/coach",     label: "Coach-Dashboard", icon: Users,     desc: "Top-Potenziale pro Mitarbeiter & Trainingsplan." },
];

function SparringLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (u: string) => path === u || path.startsWith(u + "/");
  const hideChrome = path.startsWith("/sparring/voice");

  if (hideChrome) return <Outlet />;

  return (
    <div>
      <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 max-w-7xl">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="font-serif text-2xl sm:text-3xl">Sparring</h1>
          <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900">
            Modul · KI-Training
          </span>
        </div>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Übung macht Abschlüsse: Live-Sprach-Sparring, gezielte Einwand-Drills und Coaching-Auswertung – alles in einem Modul.
        </p>
        <nav className="flex gap-1 overflow-x-auto border-b mt-4 -mx-4 px-4 sm:mx-0 sm:px-0">
          {TABS.map((t) => {
            const active = isActive(t.url);
            return (
              <Link
                key={t.url}
                to={t.url}
                title={t.desc}
                className={`flex items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition ${
                  active
                    ? "border-primary text-foreground font-medium"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <t.icon className="h-4 w-4 shrink-0" />
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
