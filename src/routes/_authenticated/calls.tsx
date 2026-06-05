import { createFileRoute, Link, Outlet, useMatches } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { listCallRecordings } from "@/lib/calls.functions";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/calls")({
  component: CallsInbox,
  head: () => ({ meta: [{ title: "Call-Coach" }] }),
});

function fmtDuration(s?: number | null) {
  if (!s) return "—";
  const m = Math.floor(s / 60); const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function statusVariant(s: string): "default" | "secondary" | "outline" | "destructive" {
  if (s === "analyzed") return "default";
  if (s === "transcribed") return "secondary";
  if (s === "failed") return "destructive";
  return "outline";
}

function CallsInbox() {
  const matches = useMatches();
  const isChild = matches[matches.length - 1]?.routeId !== "/_authenticated/calls";
  if (isChild) return <Outlet />;
  const [scope, setScope] = useState<"mine" | "team" | "all">("mine");
  const fetchList = useServerFn(listCallRecordings);
  const { data, isLoading } = useQuery({
    queryKey: ["call-recordings", scope],
    queryFn: () => fetchList({ data: { scope, limit: 100 } }),
  });

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl">Call-Coach</h1>
          <p className="text-sm text-muted-foreground">
            Aufnahmen, Transkripte und Coaching-Analysen — nur mit dokumentierter Einwilligung.
          </p>
        </div>
        <Tabs value={scope} onValueChange={(v) => setScope(v as any)} className="w-full sm:w-auto">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="mine" className="flex-1 sm:flex-none">Meine Calls</TabsTrigger>
            <TabsTrigger value="team" className="flex-1 sm:flex-none">Team</TabsTrigger>
            <TabsTrigger value="all" className="flex-1 sm:flex-none">Alle</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <ModuleExplainer
        intro="Call-Coach wandelt jedes Telefonat automatisch in strukturiertes Wissen um: Aufnahme, Transkript, Zusammenfassung, Sentiment, Einwände und Kaufsignale. Das Live-Gesprächsradar coacht dich während des Gesprächs in Echtzeit — alle Kennzahlen werden hier gesammelt und sind drillbar nach Phase und Sekundenmarke."
        benefits={[
          "Kein manuelles Mitschreiben mehr — Transkript & Zusammenfassung automatisch nach jedem Call",
          "Live-Coaching schlägt während des Gesprächs Antworten auf Einwände und Kaufsignale vor",
          "Objektive Qualitätsmessung statt Bauchgefühl: Score, Closing-Wahrscheinlichkeit, Stresslevel",
          "Vergleich über Zeit: Wer macht welche Fortschritte? Welche Argumente überzeugen?",
        ]}
        sections={[
          {
            title: "Analysierte Parameter (KI-Indikatoren, keine Diagnose)",
            items: [
              { label: "Gesprächsqualität (0–100)", description: "Klarheit, Struktur, Empathie, aktives Zuhören.", tone: "good" },
              { label: "Closing-Wahrscheinlichkeit (0–100)", description: "Geschätzte Abschluss-Chance auf Basis der Signale im Verlauf.", tone: "good" },
              { label: "Widerstandslevel (0–100)", description: "Stärke der Einwände und Skepsis des Gegenübers.", tone: "warn" },
              { label: "Stress-Indikator (0–100)", description: "Sprechtempo, Pausen, Tonfall — Hinweis auf Anspannung.", tone: "warn" },
              { label: "Verkäufer-Dominanz (0–100)", description: "Redeanteil & Steuerung; >70 = zu wenig Zuhören.", tone: "warn" },
              { label: "Erkannte Einwände", description: "z. B. Preis, Timing, Vertrauen, Zuständigkeit." },
              { label: "Kaufsignale", description: "Fragen zu Konditionen, nächsten Schritten, Vertragsdetails." },
              { label: "Empfohlene nächste Aktion", description: "Konkreter Coaching-Hinweis für die nächsten Sekunden." },
            ],
          },
          {
            title: "Mögliche Ergebnisse / Klassifikationen",
            items: [
              { label: "Hot — sofort nachfassen", description: "Hohe Closing-Wahrscheinlichkeit, klare Kaufsignale.", tone: "good" },
              { label: "Warm — Termin sichern", description: "Gute Qualität, aber noch Einwände offen.", tone: "good" },
              { label: "Cold — nachqualifizieren", description: "Niedriger Score, viele Widerstände, Bedarf unklar.", tone: "warn" },
              { label: "Risiko — eskalieren", description: "Hoher Stress, niedrige Qualität, Beschwerde-Indikatoren.", tone: "bad" },
              { label: "Coaching-Lead", description: "Verkäufer-Dominanz dauerhaft >75 oder fehlende Empathie-Marker." },
              { label: "Compliance-Hinweis", description: "Versprechen ohne Deckung, fehlende Einwilligung, Reizworte.", tone: "bad" },
            ],
          },
        ]}
        footnote={
          <>
            Aufnahme ist nur mit dokumentierter Einwilligung der Gesprächspartner zulässig. Die Werte
            sind <strong>Indikatoren zur Selbst-Reflexion</strong> — keine medizinische, psychologische
            oder rechtliche Diagnose.
          </>
        }
      />

      <Card className="divide-y">
        {isLoading && <div className="p-6 text-sm text-muted-foreground">Lade…</div>}
        {!isLoading && (data?.recordings?.length ?? 0) === 0 && (
          <div className="p-6 text-sm text-muted-foreground">
            Noch keine Aufnahmen vorhanden. Aufnahme ist standardmäßig <strong>aktiv (Pflicht)</strong> — sobald der erste Call läuft, erscheinen die Aufnahmen hier. Regeln anpassen unter <em>Administration → Daten &amp; Logik → Aufnahme-Regeln</em>.
          </div>
        )}
        {data?.recordings?.map((r: any) => (
          <Link
            key={r.id}
            to="/calls/$id"
            params={{ id: r.id }}
            className="flex items-center justify-between gap-4 p-4 hover:bg-muted/30"
          >
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">
                {new Date(r.started_at).toLocaleString("de-DE")}
              </div>
              <div className="text-xs text-muted-foreground truncate">
                Dauer {fmtDuration(r.duration_seconds)} · Lead {r.case_id?.slice(0, 8) ?? "—"}
              </div>
            </div>
            <Badge variant={statusVariant(r.status)}>{r.status}</Badge>
          </Link>
        ))}
      </Card>
    </div>
  );
}
