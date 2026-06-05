import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { startSparringSession, listSparringSessions } from "@/lib/sparring.functions";
import { crawlCompanyContext } from "@/lib/company-context.functions";
import { ROLES, FRAMEWORKS, MODE_LABELS, type SparringMode } from "@/lib/sparring-config";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Loader2, Mic, Sparkles, ArrowRight, History, Globe, Check, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/sparring/new")({
  component: NewSparringPage,
  head: () => ({
    meta: [
      { title: "Neues Voice-Sparring · Sparring" },
      {
        name: "description",
        content:
          "Starte ein Live-Sprach-Sparring mit einer KI-Persona: wähle Rolle, Framework, Schwierigkeit und Modus (Verkauf oder Rollentausch).",
      },
    ],
  }),
});

function NewSparringPage() {
  const start = useServerFn(startSparringSession);
  const list = useServerFn(listSparringSessions);
  const crawl = useServerFn(crawlCompanyContext);
  const navigate = useNavigate();

  const [roleId, setRoleId] = useState(ROLES[0].id);
  const [frameworkId, setFrameworkId] = useState(FRAMEWORKS[0].id);
  const [mode, setMode] = useState<SparringMode>("sales");
  const [difficulty, setDifficulty] = useState(3);
  const [scenario, setScenario] = useState("");
  const [productName, setProductName] = useState("");
  const [starting, setStarting] = useState(false);

  // Phase 4-H: Company-Context-Crawl
  const [contextUrl, setContextUrl] = useState("");
  const [contextLoading, setContextLoading] = useState(false);
  const [contextText, setContextText] = useState("");
  const [contextError, setContextError] = useState<string | null>(null);

  const { data: history } = useQuery({
    queryKey: ["sparring", "history", "me"],
    queryFn: () => list({ data: { scope: "me", limit: 10 } }),
  });

  async function handleFetchContext() {
    if (!contextUrl) return;
    setContextLoading(true);
    setContextError(null);
    // Auto-Prefix: Nutzer geben oft "www.firma.de" ohne Schema ein
    let normalized = contextUrl.trim();
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
      setContextUrl(normalized);
    }
    try {
      const res = await crawl({ data: { url: normalized } });
      setContextText(res.context);
    } catch (e: any) {
      setContextError(e?.message ?? "Abruf fehlgeschlagen");
      setContextText("");
    } finally {
      setContextLoading(false);
    }
  }

  function clearContext() {
    setContextText("");
    setContextError(null);
  }

  async function handleStart() {
    setStarting(true);
    try {
      const res = await start({
        data: {
          roleId,
          frameworkId,
          mode,
          difficulty,
          scenario: scenario || undefined,
          productName: productName || undefined,
          companyContextUrl: contextText ? contextUrl : undefined,
          companyContext: contextText || undefined,
        },
      });
      navigate({ to: "/sparring/voice/$sessionId", params: { sessionId: res.sessionId } });
    } catch (e: any) {
      console.error(e);
      setStarting(false);
    }
  }

  return (
    <div className="mx-auto w-full px-4 sm:px-6 max-w-5xl py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold flex items-center gap-2">
          <Sparkles className="h-6 w-6 text-primary" />
          Voice-Sparring starten
        </h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Übe Verkaufsgespräche live in der Sprache mit KI-Personas. Wähle Rolle, Framework und Schwierigkeit – am Ende erhältst du eine KPI-Auswertung.
        </p>
      </div>

      <ModuleExplainer
        title="So funktioniert Voice-Sparring"
        intro="Du sprichst live mit einer KI-Persona, die deine Zielkundschaft simuliert. Du wählst Rolle (z. B. CFO/Einkauf), ein Verkaufsframework (SPIN, Challenger, Sandler …), eine Schwierigkeitsstufe und optional einen Firmenkontext per URL — die KI crawlt die Seite und nutzt sie als Vorwissen. Am Ende bekommst du Score, Stärken/Schwächen und konkrete Coaching-Tipps."
        benefits={[
          "Realistische Sprach-Konversation ohne echten Kunden — beliebig wiederholbar",
          "Firmenkontext-URL (z. B. Website des Prospects) wird gecrawlt → Persona kennt dein Produkt",
          "Auswertung auf derselben 0–100 Skala wie Real-Calls (siehe Drill-Analytics)",
          "Sales-Prinzipien (4-Schritt-Einwand, Wertverankerung, Closing-Logik) sind als Bewertungsmaßstab fest eingebettet",
        ]}
        sections={[
          {
            title: "Modi",
            items: [
              { label: "Sales", description: "Du verkaufst, die KI ist Buyer mit Einwänden, Fragen und Skepsis." },
              { label: "Role-Swap", description: "Die KI verkauft, du bist Buyer — schärft dein Gefühl für Buyer-Perspektive." },
            ],
          },
          {
            title: "Schwierigkeit (pro Session)",
            items: [
              { label: "1–2 Junior/Aufbau", description: "Geduldig, kleinere Einwände, ideal zum Eintauchen.", tone: "good" },
              { label: "3 Standard", description: "Ausgewogen — fordert Discovery + Wertargumentation." },
              { label: "4–5 Fortgeschritten/Senior", description: "Hart, Multi-Stakeholder, Preisdruck, Konkurrenzvergleich.", tone: "warn" },
            ],
          },
        ]}
        footnote="Mikrofon-Zugriff wird benötigt. Audio wird nur zur Live-Analyse verarbeitet, keine permanente Aufnahme. Sales-Prinzipien sind organisationsweit aus den KI-Settings konfigurierbar."
      />


      <Card className="p-5 space-y-5">
        <div className="space-y-2">
          <Label>Modus</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(["sales", "role_swap"] as SparringMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`text-left p-3 rounded-md border text-sm transition-colors ${
                  mode === m ? "bg-primary/10 border-primary" : "hover:bg-muted"
                }`}
              >
                <div className="font-medium">{MODE_LABELS[m]}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Persona / Rolle</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ROLES.map((r) => (
              <button
                key={r.id}
                onClick={() => setRoleId(r.id)}
                className={`text-left p-3 rounded-md border text-sm transition-colors ${
                  roleId === r.id ? "bg-primary/10 border-primary" : "hover:bg-muted"
                }`}
              >
                <div className="font-medium">{r.label}</div>
                <div className="text-xs text-muted-foreground mt-0.5">{r.short}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Framework</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FRAMEWORKS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFrameworkId(f.id)}
                className={`text-left p-3 rounded-md border text-sm transition-colors ${
                  frameworkId === f.id ? "bg-primary/10 border-primary" : "hover:bg-muted"
                }`}
              >
                <div className="font-medium">{f.label}</div>
                <div className="text-xs text-muted-foreground mt-0.5">{f.short}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Schwierigkeit: <span className="font-mono">{difficulty}/5</span></Label>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={difficulty}
            onChange={(e) => setDifficulty(Number(e.target.value))}
            className="w-full accent-primary"
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Junior</span><span>Standard</span><span>Experte</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="product">Produkt/Angebot (optional)</Label>
            <Input
              id="product"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="z.B. CRM-Lizenz, Steuerberatung, …"
              maxLength={120}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="scenario">Szenario (optional)</Label>
            <Textarea
              id="scenario"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              placeholder="Kurz: Branche, Anlass, Vorinfos. Bleibt im Prompt der KI."
              maxLength={1000}
              rows={3}
            />
          </div>
        </div>

        <div className="space-y-2 border-t pt-4">
          <Label htmlFor="ctxurl" className="flex items-center gap-2">
            <Globe className="h-4 w-4" /> Kunden-Website (optional)
          </Label>
          <p className="text-xs text-muted-foreground">
            URL der Kunden-Website angeben – wir extrahieren Klartext-Auszüge und übergeben sie als Kontext an die KI-Persona für realistischere Bedarfsanalysen.
          </p>
          <div className="flex gap-2">
            <Input
              id="ctxurl"
              type="text"
              inputMode="url"
              autoComplete="url"
              value={contextUrl}
              onChange={(e) => setContextUrl(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleFetchContext(); } }}
              placeholder="z.B. www.kunden-firma.de"
              maxLength={500}
              disabled={contextLoading}
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleFetchContext}
              disabled={!contextUrl || contextLoading}
            >
              {contextLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Globe className="h-4 w-4 mr-2" />}
              Kontext abrufen
            </Button>
          </div>
          {contextError && (
            <div className="text-xs text-destructive flex items-center gap-1"><X className="h-3 w-3" /> {contextError}</div>
          )}
          {contextText && (
            <div className="rounded-md border bg-muted/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-medium flex items-center gap-1 text-emerald-600">
                  <Check className="h-3 w-3" /> Kontext geladen ({contextText.length} Zeichen)
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={clearContext}>
                  Entfernen
                </Button>
              </div>
              <pre className="text-xs whitespace-pre-wrap text-muted-foreground max-h-32 overflow-y-auto">
                {contextText.slice(0, 600)}{contextText.length > 600 ? "…" : ""}
              </pre>
            </div>
          )}
        </div>



        <div className="flex justify-end">
          <Button onClick={handleStart} disabled={starting} size="lg">
            {starting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Mic className="h-4 w-4 mr-2" />}
            Sprach-Sparring starten <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-medium flex items-center gap-2">
            <History className="h-4 w-4" /> Deine letzten Sessions
          </div>
        </div>
        {!history?.sessions?.length ? (
          <p className="text-sm text-muted-foreground">Noch keine abgeschlossenen Sparring-Sessions.</p>
        ) : (
          <ul className="divide-y">
            {history.sessions.map((s: any) => (
              <li key={s.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <div className="font-medium truncate">
                    {ROLES.find((r) => r.id === s.role)?.label ?? s.role}
                    <span className="text-muted-foreground"> · {FRAMEWORKS.find((f) => f.id === s.framework)?.label ?? s.framework}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {new Date(s.started_at).toLocaleString("de-DE")} · Schwierigkeit {s.difficulty}/5 · {Math.round((s.duration_sec ?? 0) / 60)} min
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {typeof s.overall_score === "number" && (
                    <Badge variant="outline" className="font-mono">{s.overall_score}/100</Badge>
                  )}
                  <Badge variant="secondary" className="text-xs">{s.status}</Badge>
                  <Link to="/sparring/voice/$sessionId" params={{ sessionId: s.id }}>
                    <Button variant="ghost" size="sm">Öffnen</Button>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
