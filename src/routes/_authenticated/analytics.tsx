import { createFileRoute, Link, Outlet, useRouterState, redirect, retainSearchParams, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";
import { LayoutDashboard, GitMerge, Megaphone, Grid3x3, Euro, ScrollText, Lock, Sparkles, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModuleIntro } from "@/components/ModuleIntro";
import { useMarketingAnalyticsAddon, ADDON_TIER_DEFAULTS, TIER_MODULES } from "@/hooks/useMarketingAnalyticsAddon";
import { bumpLabelCompute, recordRender } from "@/lib/perf-monitor";

type Attribution = "first" | "last";
type Days = 7 | 30 | 90 | 365;

type AnalyticsSearch = { attr: Attribution; days: Days };

export const Route = createFileRoute("/_authenticated/analytics")({
  component: AnalyticsLayout,
  beforeLoad: ({ location }) => {
    if (location.pathname === "/analytics") throw redirect({ to: "/analytics/overview" });
  },
  validateSearch: (s: Record<string, unknown>): AnalyticsSearch => {
    const d = Number(s.days);
    const days: Days = (d === 7 || d === 90 || d === 365) ? (d as Days) : 30;
    return {
      attr: s.attr === "first" ? "first" : "last",
      days,
    };
  },
  search: { middlewares: [retainSearchParams(["attr", "days"])] },
});

const items = [
  { url: "/analytics/overview", label: "Übersicht", icon: LayoutDashboard, key: "overview", desc: "Kernkennzahlen auf einen Blick: Leads, Termine, Abschlüsse und Trend." },
  { url: "/analytics/funnel", label: "Funnel", icon: GitMerge, key: "funnel", desc: "Stufenweise Conversion: Lead → Qualifiziert → Termin → Gewonnen, inkl. Drop-off." },
  { url: "/analytics/campaigns", label: "Kampagnen", icon: Megaphone, key: "campaigns", desc: "Performance pro Kampagne aus Meta, Google Ads & LinkedIn." },
  { url: "/analytics/attribution", label: "Attribution", icon: Layers, key: "attribution", desc: "First-Touch vs. Last-Touch – wer hat den Lead wirklich gebracht." },
  { url: "/analytics/matrix", label: "Matrix", icon: Grid3x3, key: "matrix", desc: "Quelle × Kampagne × Outcome als Heatmap zur Optimierung." },
  { url: "/analytics/costs", label: "Kosten", icon: Euro, key: "costs", desc: "CPL, CPQ und CPW pro Quelle – wo sich der Werbespend rechnet." },
  { url: "/analytics/webhook-log", label: "Webhook-Log", icon: ScrollText, key: "webhook-log", desc: "Eingehende Webhook-Events der letzten Tage zur Fehlersuche." },
];

const RANGES: { d: Days; label: string }[] = [
  { d: 7, label: "7 T" },
  { d: 30, label: "30 T" },
  { d: 90, label: "90 T" },
  { d: 365, label: "12 M" },
];

function AnalyticsLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { attr, days } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const setAttr = (a: Attribution) =>
    navigate({ search: (prev: any) => ({ ...prev, attr: a }) });
  const setDays = (d: Days) =>
    navigate({ search: (prev: any) => ({ ...prev, days: d }) });

  const { data: addonState, isLoading: addonLoading } = useMarketingAnalyticsAddon();
  const tier = addonState?.tier ?? null;
  const allowedKeys = tier ? TIER_MODULES[tier] : [];
  const tierMeta = tier ? ADDON_TIER_DEFAULTS[tier] : null;

  // Genau eine Berechnung pro Page-Render: Label/Beschreibung der aktiven Sub-Route.
  const currentItem = useMemo(() => {
    bumpLabelCompute(path);
    return items.find(i => path === i.url || path.startsWith(i.url + "/"));
  }, [path]);
  const currentAllowed = !currentItem || allowedKeys.includes(currentItem.key);

  // Render-Zeit messen (Mount → Commit) und im Perf-Monitor ablegen.
  const renderStart = useRef<number>(typeof performance !== "undefined" ? performance.now() : 0);
  useEffect(() => {
    if (typeof performance === "undefined") return;
    const ms = performance.now() - renderStart.current;
    recordRender({ path, renderMs: ms, surface: "analytics" });
    renderStart.current = performance.now();
  }, [path]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl">
      <div className="mb-4 sm:mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-serif text-2xl sm:text-3xl">Marketing Analytics</h1>
            {tierMeta && (
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-amber-50 text-amber-700 border-amber-200">
                <Sparkles className="inline h-3 w-3 mr-1" />Add-on · {tierMeta.label}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">Attribution, Funnel und Kampagnenleistung – live aus eingehenden Webhook-Daten.</p>
        </div>
        {tier && (
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col items-start gap-1">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Zeitraum</span>
              <div className="inline-flex rounded-md border bg-background p-0.5">
                {RANGES.map(r => {
                  const blocked = !!tierMeta && (
                    (r.d === 90 && tierMeta.retention_days < 90) ||
                    (r.d === 365 && tierMeta.retention_days < 365)
                  );
                  return (
                    <Button key={r.d} size="sm" variant={days === r.d ? "default" : "ghost"}
                      disabled={blocked}
                      title={blocked ? `Im ${tierMeta?.label}-Add-on auf ${tierMeta?.retention_days} Tage begrenzt` : undefined}
                      className="h-7 px-3 text-xs" onClick={() => setDays(r.d)}>{r.label}</Button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col items-start gap-1">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Attribution</span>
              <div className="inline-flex rounded-md border bg-background p-0.5">
                <Button size="sm" variant={attr === "first" ? "default" : "ghost"}
                  className="h-7 px-3 text-xs" onClick={() => setAttr("first")}>First-Touch</Button>
                <Button size="sm" variant={attr === "last" ? "default" : "ghost"}
                  className="h-7 px-3 text-xs" onClick={() => setAttr("last")}>Last-Touch</Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <ModuleIntro
        storageKey="analytics"
        title="Wofür ist Marketing Analytics da?"
        lede="Eine zentrale Sicht auf alle Lead- und Werbedaten – von der Anzeige bis zum Abschluss. Du erkennst sofort, welche Quellen, Kampagnen und Keywords echte Termine und Umsatz bringen, statt dich auf Bauchgefühl zu verlassen."
        benefits={[
          "Voller Funnel auf einen Blick: Lead → Qualifiziert → Termin → Gewonnen, inkl. Drop-off pro Stufe.",
          "Kosten- und Wirtschaftlichkeitsrechnung pro Quelle: CPL, CPQ, CPW – siehst du, welcher Euro Werbespend sich rechnet.",
          "First-Touch- vs. Last-Touch-Attribution per Schalter – ehrliche Bewertung von Awareness- und Performance-Kanälen.",
          "Heatmap & Score-Verteilung zeigen, wann gute Leads kommen und wie qualifiziert dein Traffic wirklich ist.",
          "CSV-Export aller Ansichten für Reporting nach außen oder Reinblick in Excel.",
          "Alles datenschutzkonform aus eigenen Webhooks – keine Drittanbieter-Cookies nötig.",
        ]}
        footnote="Die Daten aktualisieren sich live, sobald Webhooks von Meta, Google Ads, LinkedIn oder Calendly eintreffen. Konfiguration unter Administration → Marketing-Integrationen."
        defaultOpen={false}
      />

      {!addonLoading && !tier && (
        <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/40 p-6 sm:p-8 text-center">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 mb-3">
            <Sparkles className="h-4 w-4" /> Optionales Add-on
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold mb-2">Marketing Analytics ist nicht aktiv</h2>
          <p className="text-sm text-muted-foreground max-w-2xl mx-auto mb-5">
            Funnel, Attribution, Kampagnen-ROI und Webhook-Auswertungen lassen sich als Add-on hinzubuchen –
            <strong> 25 % Aufschlag auf deine monatliche Hauptlizenz</strong>. Drei Stufen je nach Quellen-Anzahl
            und gewünschter Datenhaltung.
          </p>
          <Link to="/pricing" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-amber-500 text-white hover:bg-amber-600 transition-colors">
            Add-on im Tarifbereich aktivieren
          </Link>
        </div>
      )}

      {tier && (
        <div className="grid lg:grid-cols-[200px_1fr] gap-4 lg:gap-6">
          <nav className="flex lg:flex-col gap-1 lg:gap-0.5 lg:space-y-0.5 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 pb-2 lg:pb-0 border-b lg:border-b-0">
            {items.map(i => {
              const active = path === i.url || path.startsWith(i.url + "/");
              const allowed = allowedKeys.includes(i.key);
              if (!allowed) {
                return (
                  <span key={i.url}
                    title={`${i.desc} (Verfügbar ab Pro/Scale-Add-on)`}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-md whitespace-nowrap shrink-0 text-muted-foreground/60 cursor-not-allowed">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>{i.label}</span>
                  </span>
                );
              }
              return (
                <Link key={i.url} to={i.url} search={(prev: any) => ({ ...prev })}
                  title={i.desc}
                  className={`flex items-center gap-2 px-3 py-1.5 text-sm rounded-md whitespace-nowrap shrink-0 ${active ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                  <i.icon className="h-4 w-4 shrink-0" />
                  <span>{i.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="min-w-0">
            {currentItem && (
              <div className="mb-3 flex items-center gap-2 text-xs sm:text-sm text-muted-foreground">
                <currentItem.icon className="h-3.5 w-3.5 shrink-0" />
                <span><strong className="text-foreground">{currentItem.label}:</strong> {currentItem.desc}</span>
              </div>
            )}
            {currentAllowed ? (
              <Outlet />
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-6 text-sm">
                <div className="font-semibold mb-1 flex items-center gap-2">
                  <Lock className="h-4 w-4" /> Diese Ansicht ist im {tierMeta?.label}-Add-on nicht enthalten
                </div>
                <p className="text-muted-foreground mb-3">
                  Upgrade auf eine höhere Add-on-Stufe, um Funnel, Matrix, Kosten oder den Webhook-Log freizuschalten.
                </p>
                <Link to="/pricing" className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700 underline">
                  Add-on upgraden
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
