// Call-Coach audit page — lists past Live-Gesprächsradar sessions
// (Live Sales Signal Engine) grouped by session_key with KPI summaries.
import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, Loader2, ChevronRight } from "lucide-react";
import { ModuleExplainer } from "@/components/ModuleExplainer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PlaybooksTab } from "@/components/call-intelligence/PlaybooksTab";
import { KnowledgeBaseTab } from "@/components/call-intelligence/KnowledgeBaseTab";
import { SuggestionsQueueTab } from "@/components/call-intelligence/SuggestionsQueueTab";
import { CallSessionsListTab } from "@/components/call-intelligence/CallSessionsListTab";
import { PlaybookReportingTab } from "@/components/call-intelligence/PlaybookReportingTab";
import { CoachingReportTab } from "@/components/admin/CoachingReportTab";

const VALID_TABS = ["sessions", "coaching", "playbooks", "reporting", "knowledge", "suggestions"] as const;
type CITab = typeof VALID_TABS[number];

export const Route = createFileRoute("/_authenticated/admin/call-intelligence")({
  component: CallIntelligenceShell,
  validateSearch: (s: Record<string, unknown>) => {
    const t = typeof s.tab === "string" && (VALID_TABS as readonly string[]).includes(s.tab)
      ? (s.tab as CITab)
      : undefined;
    return { tab: t };
  },
});

function CallIntelligenceShell() {
  const { tab } = useSearch({ from: "/_authenticated/admin/call-intelligence" });
  const [active, setActive] = useState<CITab>(tab ?? "sessions");
  useEffect(() => { if (tab) setActive(tab); }, [tab]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" /> Call-Coach & Coaching
        </h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Live-Gesprächsanalyse, Coaching-Report, Playbooks, Wissensbasis und Genehmigungs-Queue für neue Einwand-Vorlagen.
        </p>
        <p className="text-xs text-muted-foreground mt-2 max-w-2xl">
          Hinweis: Live-Audio-Coaching während des Telefonats ist nur mit Telefonie-Anbietern
          möglich, die Echtzeit-Audio-Streams unterstützen (Twilio Media Streams, Telnyx).
          Mit Placetel, Sipgate oder generischen CTI-Anbietern steht ausschließlich die
          Post-Call-Auswertung (Aufnahme + Transkript nach Gesprächsende) zur Verfügung.
          Konfiguration unter <code>/admin/telephony</code>.
        </p>
      </div>
      <Tabs value={active} onValueChange={(v) => setActive(v as CITab)} className="w-full">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="sessions">Sitzungen</TabsTrigger>
          <TabsTrigger value="coaching">Coaching-Report</TabsTrigger>
          <TabsTrigger value="playbooks">Playbooks</TabsTrigger>
          <TabsTrigger value="reporting">Reporting</TabsTrigger>
          <TabsTrigger value="knowledge">Wissensbasis</TabsTrigger>
          <TabsTrigger value="suggestions">Vorschlag-Queue</TabsTrigger>
        </TabsList>
        <TabsContent value="sessions" className="mt-4 space-y-6">
          <CallSessionsListTab />
          <details className="border-t pt-4">
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Legacy: Live-Gesprächsradar Snapshots</summary>
            <div className="mt-3"><CallIntelligencePage /></div>
          </details>
        </TabsContent>
        <TabsContent value="coaching" className="mt-4"><CoachingReportTab /></TabsContent>
        <TabsContent value="playbooks" className="mt-4"><PlaybooksTab /></TabsContent>
        <TabsContent value="reporting" className="mt-4"><PlaybookReportingTab /></TabsContent>
        <TabsContent value="knowledge" className="mt-4"><KnowledgeBaseTab /></TabsContent>
        <TabsContent value="suggestions" className="mt-4"><SuggestionsQueueTab /></TabsContent>
      </Tabs>
    </div>
  );
}

type Snap = {
  id: string;
  session_key: string;
  ts_seconds: number;
  conversation_quality_score: number | null;
  closing_probability: number | null;
  resistance_level: number | null;
  stress_indicator_level: number | null;
  seller_dominance: number | null;
  recommended_action: string | null;
  current_risk: string | null;
  detected_objection: string | null;
  detected_buying_signal: string | null;
  confidence: number | null;
  case_id: string | null;
  user_id: string;
  created_at: string;
};

function avg(values: (number | null)[]): number | null {
  const xs = values.filter((v): v is number => typeof v === "number");
  if (!xs.length) return null;
  return Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
}

function CallIntelligencePage() {
  const { hasPermission } = useAuth();
  const allowed = hasPermission("manage_system_settings");
  const [loading, setLoading] = useState(true);
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const [openSession, setOpenSession] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) { setLoading(false); return; }
    setLoading(true);
    supabase
      .from("live_call_intelligence_snapshots")
      .select("id, session_key, ts_seconds, conversation_quality_score, closing_probability, resistance_level, stress_indicator_level, seller_dominance, recommended_action, current_risk, detected_objection, detected_buying_signal, confidence, case_id, user_id, created_at")
      .order("created_at", { ascending: false })
      .limit(1000)
      .then(({ data, error }) => {
        if (error) console.error(error);
        setSnaps((data ?? []) as Snap[]);
        setLoading(false);
      });
  }, [allowed]);

  const sessions = useMemo(() => {
    const map = new Map<string, Snap[]>();
    for (const s of snaps) {
      if (!map.has(s.session_key)) map.set(s.session_key, []);
      map.get(s.session_key)!.push(s);
    }
    return Array.from(map.entries())
      .map(([key, list]) => {
        const sorted = list.slice().sort((a, b) => a.ts_seconds - b.ts_seconds);
        const last = sorted[sorted.length - 1];
        return {
          key,
          startedAt: sorted[0].created_at,
          duration: sorted[sorted.length - 1].ts_seconds,
          count: sorted.length,
          avgQuality: avg(sorted.map((s) => s.conversation_quality_score)),
          avgClosing: avg(sorted.map((s) => s.closing_probability)),
          avgResistance: avg(sorted.map((s) => s.resistance_level)),
          avgStress: avg(sorted.map((s) => s.stress_indicator_level)),
          avgDominance: avg(sorted.map((s) => s.seller_dominance)),
          finalAction: last.recommended_action,
          caseId: last.case_id,
          snaps: sorted,
        };
      })
      .sort((a, b) => (a.startedAt > b.startedAt ? -1 : 1));
  }, [snaps]);

  if (!allowed) {
    return <Card className="p-6"><p className="text-sm">Keine Berechtigung für Call-Coach.</p></Card>;
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif flex items-center gap-2">
          <Activity className="h-5 w-5 text-primary" /> Call-Coach
        </h2>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Verlauf der Live-Gesprächsradar-Sitzungen (Live Sales Signal Engine). Jede Sitzung fasst die
          KI-Wirkungseinschätzungen pro Gespräch zusammen — keine Diagnose, sondern Indikatoren.
        </p>
      </div>

      <ModuleExplainer
        defaultOpen={false}
        intro="Call-Coach analysiert jedes Gespräch in Echtzeit auf 5 Hauptkennzahlen, erkannte Einwände und Kaufsignale. Die hier sichtbaren Sitzungen sind alle Live-Coaching-Verläufe — pro Sitzung gruppiert nach session_key, jede Zeile ist ein Snapshot im Sekundenraster mit Empfehlungen und Risiken."
        benefits={[
          "Objektive Bewertung statt Bauchgefühl — gleiche Skala für jedes Gespräch und jeden Verkäufer",
          "Coaching-Punkte sind belegbar (Sekundenmarke + erkanntes Signal)",
          "Compliance-Spuren sichtbar: erkannte Risiken, Versprechen, Reizworte",
          "Datenbasis für gezieltes Training — wo verlieren Verkäufer Gespräche?",
        ]}
        sections={[
          {
            title: "Analysierte Parameter (Skala 0–100)",
            items: [
              { label: "Gesprächsqualität (Q)", description: "Klarheit, Struktur, Empathie, aktives Zuhören.", tone: "good" },
              { label: "Closing-Wahrscheinlichkeit (C)", description: "Geschätzte Abschluss-Chance im aktuellen Verlauf.", tone: "good" },
              { label: "Widerstandslevel (R)", description: "Stärke der Einwände und Skepsis.", tone: "warn" },
              { label: "Stress-Indikator", description: "Sprechtempo, Pausen, Tonfall des Gegenübers.", tone: "warn" },
              { label: "Verkäufer-Dominanz", description: "Redeanteil & Steuerung — >70 = zu wenig Zuhören.", tone: "warn" },
              { label: "Erkannte Einwände", description: "Preis, Timing, Vertrauen, Zuständigkeit, …" },
              { label: "Kaufsignale", description: "Fragen zu Konditionen, nächsten Schritten, Vertrag." },
              { label: "Empfohlene Aktion", description: "Konkreter Coaching-Hinweis pro Snapshot." },
            ],
          },
          {
            title: "Mögliche Klassifikationen / Ergebnisse",
            items: [
              { label: "Hot — sofort schließen", description: "C ≥ 75, klare Kaufsignale, niedriger Widerstand.", tone: "good" },
              { label: "Warm — Termin sichern", description: "Q hoch, C 50–75, einzelne offene Einwände.", tone: "good" },
              { label: "Cold — nachqualifizieren", description: "Q < 50 oder R > 65, Bedarf unklar.", tone: "warn" },
              { label: "Risiko — eskalieren / abbrechen", description: "Stress > 70 + R > 70, Beschwerde-Indikatoren.", tone: "bad" },
              { label: "Coaching-Fall", description: "Dominanz dauerhaft > 75 oder fehlende Empathie-Marker." },
              { label: "Compliance-Hinweis", description: "Versprechen ohne Deckung, fehlende Einwilligung, Reizworte.", tone: "bad" },
            ],
          },
        ]}
        footnote={
          <>
            Die Werte sind <strong>KI-Indikatoren zur Selbst-Reflexion und zum Coaching</strong> — keine
            medizinische, psychologische oder rechtliche Diagnose. Aufnahme nur mit dokumentierter
            Einwilligung.
          </>
        }
      />

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Lade Sitzungen …
        </div>
      ) : sessions.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Noch keine Live-Gesprächsradar-Sitzungen aufgezeichnet. Aktiviere das Modul im Anrufdialog,
          um Live-Coaching während eines Gesprächs zu erhalten.
        </Card>
      ) : (
        <div className="space-y-2">
          {sessions.map((s) => {
            const isOpen = openSession === s.key;
            return (
              <Card key={s.key} className="p-3">
                <button
                  type="button"
                  onClick={() => setOpenSession(isOpen ? null : s.key)}
                  className="w-full text-left flex items-center gap-3"
                >
                  <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap text-sm">
                      <span className="font-medium">{new Date(s.startedAt).toLocaleString("de-DE")}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {Math.floor(s.duration / 60)}:{String(s.duration % 60).padStart(2, "0")} min
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">{s.count} Snapshots</Badge>
                    </div>
                    {s.finalAction && (
                      <div className="text-xs text-muted-foreground truncate mt-0.5">
                        Letzte Empfehlung: {s.finalAction}
                      </div>
                    )}
                  </div>
                  <div className="hidden md:grid grid-cols-5 gap-2 w-[420px] shrink-0">
                    <Mini label="Qualität" value={s.avgQuality} />
                    <Mini label="Closing" value={s.avgClosing} />
                    <Mini label="Widerst." value={s.avgResistance} invert />
                    <Mini label="Stress" value={s.avgStress} invert />
                    <Mini label="Dom." value={s.avgDominance} invert />
                  </div>
                </button>

                {isOpen && (
                  <div className="mt-3 border-t pt-3 space-y-1.5 max-h-80 overflow-y-auto">
                    {s.snaps.map((sn) => (
                      <div key={sn.id} className="grid grid-cols-[60px_1fr_auto] gap-3 text-xs items-start">
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {Math.floor(sn.ts_seconds / 60)}:{String(sn.ts_seconds % 60).padStart(2, "0")}
                        </span>
                        <div>
                          <div>{sn.recommended_action ?? sn.current_risk ?? "—"}</div>
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {sn.detected_objection && sn.detected_objection !== "none" && (
                              <Badge variant="destructive" className="text-[9px]">Einwand: {sn.detected_objection}</Badge>
                            )}
                            {sn.detected_buying_signal && sn.detected_buying_signal !== "none" && (
                              <Badge className="text-[9px]">Kaufsignal: {sn.detected_buying_signal}</Badge>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-2 text-[10px] text-muted-foreground tabular-nums">
                          <span>Q {sn.conversation_quality_score ?? "—"}</span>
                          <span>C {sn.closing_probability ?? "—"}</span>
                          <span>R {sn.resistance_level ?? "—"}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Mini({ label, value, invert }: { label: string; value: number | null; invert?: boolean }) {
  const v = value ?? 0;
  const tone = invert
    ? v > 65 ? "bg-destructive" : v > 45 ? "bg-amber-500" : "bg-emerald-500"
    : v >= 65 ? "bg-emerald-500" : v >= 45 ? "bg-amber-500" : "bg-destructive";
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>{label}</span>
        <span className="tabular-nums font-medium text-foreground">{value ?? "—"}</span>
      </div>
      <div className={`h-1 rounded-full bg-muted overflow-hidden`}>
        <div className={`h-full ${tone}`} style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}
