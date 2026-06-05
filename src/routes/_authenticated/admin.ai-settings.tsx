// Admin: KI-Modelle, API-Keys und Nutzung
import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Sparkles, Key, BarChart3, Trash2, Loader2, Gauge, ToggleLeft } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  listOrgApiKeys, setOrgApiKey, deleteOrgApiKey,
  getAiModes, setAiMode, getAiUsageSummary,
} from "@/lib/ai-keys.functions";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ModuleExplainer } from "@/components/ModuleExplainer";

export const Route = createFileRoute("/_authenticated/admin/ai-settings")({
  component: AiSettingsPage,
});

const MODULES: Array<{ key: ModuleKey; label: string; desc: string }> = [
  { key: "live_coach", label: "Live-Coach", desc: "Echtzeit-Coaching während des Anrufs." },
  { key: "post_call_coach", label: "Post-Call Coach", desc: "Strukturiertes Feedback nach dem Gespräch." },
  { key: "transcription", label: "Transkription", desc: "Sprache-zu-Text für Aufnahmen." },
  { key: "summarize", label: "Zusammenfassung", desc: "Kurzfassungen von Calls und Aufnahmen." },
  { key: "screen_analysis", label: "Bildschirm-Analyse", desc: "Analyse von Bildschirm-Frames während Sessions." },
  { key: "script_coach", label: "Skript-Coach", desc: "Tipps und Vorschläge zu Live-Skripten." },
  { key: "contact_parsing", label: "Kontakt-Erkennung", desc: "Strukturiertes Parsen von Texten / Visitenkarten." },
];

type ModuleKey =
  | "live_coach" | "post_call_coach" | "transcription" | "summarize"
  | "screen_analysis" | "script_coach" | "contact_parsing";

type Mode = "dsgvo" | "balanced" | "performance";
const MODE_LABELS: Record<Mode, string> = {
  dsgvo: "DSGVO (EU)",
  balanced: "Balanced",
  performance: "Performance",
};

function AiSettingsPage() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id ?? null;
  if (!orgId) {
    return <Card className="p-6 text-sm text-muted-foreground">Keine aktive Organisation.</Card>;
  }
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> KI-Modelle & Keys
        </h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Wähle pro Modul den Modus (DSGVO / Balanced / Performance), hinterlege organisations-eigene API-Keys
          und prüfe Nutzung & Kosten.
        </p>
      </div>
      <Tabs defaultValue="modes" className="w-full">
        <TabsList>
          <TabsTrigger value="modes"><Sparkles className="h-4 w-4 mr-1" /> Modelle &amp; Modi</TabsTrigger>
          <TabsTrigger value="keys"><Key className="h-4 w-4 mr-1" /> API-Keys</TabsTrigger>
          <TabsTrigger value="usage"><BarChart3 className="h-4 w-4 mr-1" /> Kosten &amp; Nutzung</TabsTrigger>
        </TabsList>
        <TabsContent value="modes" className="mt-4"><ModesTab orgId={orgId} /></TabsContent>
        <TabsContent value="keys" className="mt-4"><KeysTab orgId={orgId} /></TabsContent>
        <TabsContent value="usage" className="mt-4"><UsageTab orgId={orgId} /></TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Tab 1: Modelle & Modi ───────────────────────────────────
function ModesTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const fetchModes = useServerFn(getAiModes);
  const updateMode = useServerFn(setAiMode);
  const { data, isLoading } = useQuery({
    queryKey: ["ai-modes", orgId],
    queryFn: () => fetchModes({ data: { organizationId: orgId } }),
  });
  const mut = useMutation({
    mutationFn: (v: { module: ModuleKey; mode: Mode }) => updateMode({ data: { organizationId: orgId, ...v } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ai-modes", orgId] }); toast.success("Modus aktualisiert"); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (isLoading) return <Loader />;
  return (
    <div className="grid gap-3">
      <ModuleExplainer
        title="Wie diese KI-Einstellungen wirken"
        intro="Hier steuerst du, welche Module für deine Organisation überhaupt sichtbar sind, wie streng das Live- & Post-Call-Coaching urteilt, und welcher KI-Modus (DSGVO / Balanced / Performance) pro Funktion läuft. Änderungen wirken sofort für alle Mitglieder der Org."
        benefits={[
          "Module pro Org an-/abschaltbar — z. B. Voice-Sparring nur für Sales-Teams",
          "Schwierigkeitsstufe (1–5) bestimmt Tonalität & Strenge von Coach-Tipps und Post-Call-Scores",
          "DSGVO-Modus zwingt EU-Modelle (Mistral) — auch bei sensiblen Branchen sicher einsetzbar",
          "Sales-Prinzipien sind als Bewertungs-Standard hartcodiert und gelten für Drill, Sparring, Live- und Post-Call",
        ]}
        sections={[
          {
            title: "Module (Sichtbarkeit & Schwierigkeit)",
            items: [
              { label: "Voice-Sparring & Drill", description: "Ein-/Ausblenden in der Sidebar. Bestehende Daten bleiben." },
              { label: "Live-Coach-Schwierigkeit", description: "1 Junior → 5 Senior. Wirkt auf Live-Tipps, Script-Tipps und Post-Call-Bewertung.", tone: "warn" },
            ],
          },
          {
            title: "KI-Modi pro Funktion",
            items: [
              { label: "DSGVO", description: "EU-Modelle (Mistral). Pflicht für sensible Branchen.", tone: "good" },
              { label: "Balanced", description: "Gemini Flash via Lovable AI — Standard, schnell & günstig." },
              { label: "Performance", description: "Gemini Pro / GPT-5 — höchste Qualität, höhere Kosten.", tone: "warn" },
            ],
          },
        ]}
        footnote="Sparring wählt die Schwierigkeit pro Session selbst — die Org-Einstellung gilt nur für Live- & Post-Call-Coaching."
      />
      <ModulesCard orgId={orgId} />
      <DifficultyCard orgId={orgId} />
      {MODULES.map((m) => {
        const current = (data?.[m.key] ?? "balanced") as Mode;
        return (
          <Card key={m.key} className="p-4 flex items-center gap-4 flex-wrap">
            <div className="flex-1 min-w-[200px]">
              <div className="font-medium">{m.label}</div>
              <div className="text-xs text-muted-foreground">{m.desc}</div>
            </div>
            <Select value={current} onValueChange={(v) => mut.mutate({ module: m.key, mode: v as Mode })}>
              <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="dsgvo">{MODE_LABELS.dsgvo}</SelectItem>
                <SelectItem value="balanced">{MODE_LABELS.balanced}</SelectItem>
                <SelectItem value="performance">{MODE_LABELS.performance}</SelectItem>
              </SelectContent>
            </Select>
          </Card>
        );
      })}
      <p className="text-xs text-muted-foreground mt-2">
        <strong>DSGVO:</strong> EU-Modelle (Mistral). <strong>Balanced:</strong> Gemini Flash via Lovable AI.{" "}
        <strong>Performance:</strong> Gemini Pro / GPT-5 (höhere Qualität, höhere Kosten).
      </p>
    </div>
  );
}

// ─── Module-Schaltbarkeit pro Organisation ───────────────────
function ModulesCard({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["module-enabled", orgId, "module_sparring_enabled"],
    queryFn: async () => {
      const { data } = await supabase
        .from("settings")
        .select("value")
        .eq("organization_id", orgId)
        .eq("key", "module_sparring_enabled")
        .maybeSingle();
      const v = (data?.value ?? null) as { enabled?: boolean } | null;
      return v?.enabled !== false;
    },
  });
  const save = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await supabase
        .from("settings")
        .upsert(
          { organization_id: orgId, key: "module_sparring_enabled", value: { enabled } },
          { onConflict: "organization_id,key" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["module-enabled", orgId, "module_sparring_enabled"] });
      toast.success("Modul-Einstellung gespeichert");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (isLoading) return <Loader />;
  const enabled = data ?? true;
  return (
    <Card className="p-4 border-primary/30 space-y-3">
      <div className="flex items-center gap-2">
        <ToggleLeft className="h-4 w-4 text-primary" />
        <div className="font-medium">Module für diese Organisation</div>
      </div>
      <div className="flex items-center justify-between gap-4 pt-1">
        <div className="min-w-0">
          <div className="text-sm font-medium">Voice-Sparring &amp; Einwand-Drill</div>
          <div className="text-xs text-muted-foreground">
            Blendet Voice-Sparring, Einwand-Drill und Drill-Analytics in der Seitenleiste aus, wenn deaktiviert. Bestehende Daten bleiben erhalten.
          </div>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={(v) => save.mutate(v)}
          disabled={save.isPending}
        />
      </div>
    </Card>
  );
}


const DIFFICULTY_LABELS: Record<number, { label: string; hint: string }> = {
  1: { label: "Junior", hint: "Sehr nachsichtig, lobt früh, ignoriert kleinere Schwächen." },
  2: { label: "Aufbau", hint: "Konstruktiv, Fokus auf Grundlagen (Discovery, klarer Abschluss-Schritt)." },
  3: { label: "Standard", hint: "Ausgewogene Bewertung mit klaren Verbesserungspunkten." },
  4: { label: "Fortgeschritten", hint: "Strenger Maßstab: Wertverankerung, Einwand-4-Schritt, harte Abschlusslogik konsequent eingefordert." },
  5: { label: "Senior / Experte", hint: "Sehr streng, kompromisslos auf rote Flaggen, jede unverbindliche Floskel wird markiert." },
};

function DifficultyCard({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["live-coach-difficulty", orgId],
    queryFn: async () => {
      const { data } = await supabase
        .from("settings")
        .select("value")
        .eq("organization_id", orgId)
        .eq("key", "live_coach_difficulty")
        .maybeSingle();
      const v = (data?.value ?? {}) as { level?: number };
      return Math.min(5, Math.max(1, Number(v.level ?? 3)));
    },
  });
  const [level, setLevel] = useState<number>(3);
  useEffect(() => { if (typeof data === "number") setLevel(data); }, [data]);
  const save = useMutation({
    mutationFn: async (lvl: number) => {
      const { error } = await supabase
        .from("settings")
        .upsert(
          { organization_id: orgId, key: "live_coach_difficulty", value: { level: lvl } },
          { onConflict: "organization_id,key" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["live-coach-difficulty", orgId] });
      toast.success("Schwierigkeit gespeichert");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (isLoading) return <Loader />;
  const meta = DIFFICULTY_LABELS[level];
  return (
    <Card className="p-4 space-y-3 border-primary/30">
      <div className="flex items-center gap-2">
        <Gauge className="h-4 w-4 text-primary" />
        <div className="font-medium">Schwierigkeit Live- &amp; Post-Call-Coaching</div>
        <Badge variant="secondary" className="ml-auto font-mono">{level}/5 · {meta.label}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">{meta.hint}</p>
      <input
        type="range" min={1} max={5} step={1}
        value={level}
        onChange={(e) => setLevel(Number(e.target.value))}
        onMouseUp={(e) => save.mutate(Number((e.target as HTMLInputElement).value))}
        onTouchEnd={(e) => save.mutate(Number((e.target as HTMLInputElement).value))}
        className="w-full accent-primary"
        disabled={save.isPending}
      />
      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>Junior</span><span>Aufbau</span><span>Standard</span><span>Fortgeschritten</span><span>Senior</span>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Gilt für Live-Coaching, Skript-Tipps und Post-Call-Auswertung — nicht für Sparring (dort wird pro Session gewählt).
      </p>
    </Card>
  );
}

// ─── Tab 2: API-Keys ─────────────────────────────────────────
const PROVIDERS = ["openai", "anthropic", "mistral"] as const;
type Provider = typeof PROVIDERS[number];

function KeysTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const fetchKeys = useServerFn(listOrgApiKeys);
  const setKey = useServerFn(setOrgApiKey);
  const delKey = useServerFn(deleteOrgApiKey);
  const { data, isLoading } = useQuery({
    queryKey: ["org-api-keys", orgId],
    queryFn: () => fetchKeys({ data: { organizationId: orgId } }),
  });
  const setMut = useMutation({
    mutationFn: (v: { provider: Provider; apiKey: string }) => setKey({ data: { organizationId: orgId, ...v } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["org-api-keys", orgId] }); toast.success("Schlüssel gespeichert"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const delMut = useMutation({
    mutationFn: (v: { provider: Provider }) => delKey({ data: { organizationId: orgId, ...v } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["org-api-keys", orgId] }); toast.success("Schlüssel entfernt"); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (isLoading) return <Loader />;
  const byProvider = new Map((data ?? []).map((k) => [k.provider as Provider, k]));
  return (
    <div className="grid gap-3">
      {PROVIDERS.map((p) => {
        const existing = byProvider.get(p);
        return (
          <Card key={p} className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium capitalize">{p}</div>
                {existing ? (
                  <div className="text-xs text-muted-foreground flex items-center gap-2 mt-1">
                    <span className="font-mono">{existing.key_masked}</span>
                    <Badge variant={existing.is_valid === false ? "destructive" : "secondary"}>
                      {existing.is_valid === null ? "ungeprüft" : existing.is_valid ? "gültig" : "ungültig"}
                    </Badge>
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground mt-1">Kein Schlüssel hinterlegt — System-Fallback wird verwendet.</div>
                )}
              </div>
              {existing && (
                <Button size="sm" variant="ghost" onClick={() => delMut.mutate({ provider: p })}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
            <KeyForm provider={p} onSave={(apiKey) => setMut.mutate({ provider: p, apiKey })} pending={setMut.isPending} />
          </Card>
        );
      })}
    </div>
  );
}

function KeyForm({ provider, onSave, pending }: { provider: Provider; onSave: (k: string) => void; pending: boolean }) {
  const [v, setV] = useState("");
  return (
    <form
      className="flex gap-2 items-end"
      onSubmit={(e) => { e.preventDefault(); if (v.trim().length >= 10) { onSave(v.trim()); setV(""); } }}
    >
      <div className="flex-1">
        <Label htmlFor={`k-${provider}`} className="text-xs">Neuer Schlüssel</Label>
        <Input
          id={`k-${provider}`}
          type="password"
          autoComplete="off"
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder={provider === "openai" ? "sk-..." : provider === "anthropic" ? "sk-ant-..." : "Mistral key"}
        />
      </div>
      <Button type="submit" disabled={pending || v.trim().length < 10}>Speichern</Button>
    </form>
  );
}

// ─── Tab 3: Kosten & Nutzung ─────────────────────────────────
function UsageTab({ orgId }: { orgId: string }) {
  const fetchUsage = useServerFn(getAiUsageSummary);
  const [days, setDays] = useState(30);
  const { data, isLoading } = useQuery({
    queryKey: ["ai-usage", orgId, days],
    queryFn: () => fetchUsage({ data: { organizationId: orgId, days } }),
  });
  const stats = useMemo(() => {
    const rows = data ?? [];
    let totalCost = 0;
    let totalCalls = 0;
    let totalIn = 0;
    let totalOut = 0;
    let errors = 0;
    const byModule = new Map<string, { calls: number; cost: number; errors: number }>();
    const byProvider = new Map<string, { calls: number; cost: number; errors: number }>();
    const bySource = new Map<string, { calls: number; cost: number }>();
    for (const r of rows) {
      const cost = Number(r.cost_usd ?? 0);
      const isError = !!r.error_code;
      totalCost += cost;
      totalCalls++;
      totalIn += r.input_tokens ?? 0;
      totalOut += r.output_tokens ?? 0;
      if (isError) errors++;
      const m = byModule.get(r.module_key) ?? { calls: 0, cost: 0, errors: 0 };
      m.calls++; m.cost += cost; if (isError) m.errors++; byModule.set(r.module_key, m);
      const p = byProvider.get(r.provider) ?? { calls: 0, cost: 0, errors: 0 };
      p.calls++; p.cost += cost; if (isError) p.errors++; byProvider.set(r.provider, p);
      const s = bySource.get(r.key_source) ?? { calls: 0, cost: 0 };
      s.calls++; s.cost += cost; bySource.set(r.key_source, s);
    }
    return { totalCost, totalCalls, totalIn, totalOut, errors, byModule, byProvider, bySource };
  }, [data]);

  const exportCsv = () => {
    const rows = data ?? [];
    const head = "created_at,module_key,provider,model,ai_mode,key_source,input_tokens,output_tokens,cost_usd,error_code\n";
    const body = rows.map((r) => [
      r.created_at, r.module_key, r.provider, r.model, r.ai_mode, r.key_source,
      r.input_tokens ?? 0, r.output_tokens ?? 0, Number(r.cost_usd ?? 0).toFixed(6),
      (r.error_code ?? "").replaceAll(",", ";").replaceAll("\n", " "),
    ].join(",")).join("\n");
    const blob = new Blob([head + body], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `ai-usage-${days}d.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) return <Loader />;
  const errorRate = stats.totalCalls > 0 ? (stats.errors / stats.totalCalls) * 100 : 0;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <Label className="text-xs">Zeitraum:</Label>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="7">7 Tage</SelectItem>
            <SelectItem value="30">30 Tage</SelectItem>
            <SelectItem value="90">90 Tage</SelectItem>
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={(data ?? []).length === 0} className="ml-auto">
          CSV-Export
        </Button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label="Kosten gesamt" value={`$${stats.totalCost.toFixed(4)}`} />
        <Stat label="Calls" value={String(stats.totalCalls)} />
        <Stat label="Fehler" value={`${stats.errors} (${errorRate.toFixed(1)}%)`} />
        <Stat label="Input-Tokens" value={stats.totalIn.toLocaleString("de-DE")} />
        <Stat label="Output-Tokens" value={stats.totalOut.toLocaleString("de-DE")} />
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        <Card className="p-4">
          <h3 className="font-medium text-sm mb-2">Nach Modul</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted-foreground text-left"><th>Modul</th><th className="text-right">Calls</th><th className="text-right">Fehler</th><th className="text-right">Kosten</th></tr></thead>
            <tbody>
              {[...stats.byModule.entries()].sort((a, b) => b[1].cost - a[1].cost).map(([k, v]) => (
                <tr key={k} className="border-t"><td className="py-1">{k}</td><td className="text-right">{v.calls}</td><td className="text-right">{v.errors}</td><td className="text-right">${v.cost.toFixed(4)}</td></tr>
              ))}
              {stats.byModule.size === 0 && <tr><td colSpan={4} className="text-center text-muted-foreground py-4">Keine Daten</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card className="p-4">
          <h3 className="font-medium text-sm mb-2">Nach Anbieter</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted-foreground text-left"><th>Anbieter</th><th className="text-right">Calls</th><th className="text-right">Fehler</th><th className="text-right">Kosten</th></tr></thead>
            <tbody>
              {[...stats.byProvider.entries()].sort((a, b) => b[1].cost - a[1].cost).map(([k, v]) => (
                <tr key={k} className="border-t"><td className="py-1">{k}</td><td className="text-right">{v.calls}</td><td className="text-right">{v.errors}</td><td className="text-right">${v.cost.toFixed(4)}</td></tr>
              ))}
              {stats.byProvider.size === 0 && <tr><td colSpan={4} className="text-center text-muted-foreground py-4">Keine Daten</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
      <Card className="p-4">
        <h3 className="font-medium text-sm mb-2">Nach Key-Quelle</h3>
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-muted-foreground text-left"><th>Quelle</th><th className="text-right">Calls</th><th className="text-right">Kosten</th></tr></thead>
          <tbody>
            {[...stats.bySource.entries()].sort((a, b) => b[1].cost - a[1].cost).map(([k, v]) => (
              <tr key={k} className="border-t"><td className="py-1 capitalize">{k}</td><td className="text-right">{v.calls}</td><td className="text-right">${v.cost.toFixed(4)}</td></tr>
            ))}
            {stats.bySource.size === 0 && <tr><td colSpan={3} className="text-center text-muted-foreground py-4">Keine Daten</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}

function Loader() {
  return <div className="flex items-center justify-center py-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin mr-2" /> Lade…</div>;
}
