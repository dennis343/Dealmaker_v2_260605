// Phase 3 — 5-Schritt Onboarding-Wizard für neue Instanzen.
// Schreibt direkt in public.settings via saveInstanceConfig und markiert
// onboarding_done am Ende. Nur für Nutzer mit manage_system_settings.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import {
  loadInstanceConfig,
  saveInstanceConfig,
  DEFAULT_INDUSTRY_CONFIG,
  type InstanceConfig,
  type IndustryConfig,
} from "@/lib/instanceConfig";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles, X } from "lucide-react";
import { LogoUploader } from "@/components/LogoUploader";
import { StagesEditor, FieldsEditor } from "@/components/instance/InstanceEditors";
import { materializeDefaultPipeline } from "@/lib/pipelineSync";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/onboarding")({
  component: OnboardingWizard,
  head: () => ({ meta: [{ title: "Instanz-Setup — Wizard" }] }),
});

const STEPS = [
  { id: 1, title: "Instanz-Identität", desc: "Wie heißt dieses CRM?" },
  { id: 2, title: "Branding", desc: "Farben & Logo" },
  { id: 3, title: "Vertriebsprozess", desc: "Pipeline-Stufen" },
  { id: 4, title: "KI-Prompt", desc: "Wie soll die KI Gespräche analysieren?" },
  { id: 5, title: "Lead-Felder", desc: "Welche Daten erfasst ihr pro Lead?" },
] as const;

function OnboardingWizard() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const canManage = hasPermission("manage_system_settings");

  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<InstanceConfig | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["instance-config", orgId],
    enabled: !!orgId && canManage,
    queryFn: () => loadInstanceConfig(orgId!, true),
  });

  useEffect(() => {
    if (data && !draft) setDraft({ ...data });
  }, [data, draft]);

  const progress = useMemo(() => Math.round(((step - 1) / STEPS.length) * 100), [step]);

  if (!canManage) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <Card className="p-6">
          <h1 className="font-medium">Kein Zugriff</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Nur Admins mit der Berechtigung „manage_system_settings" können die Instanz konfigurieren.
          </p>
        </Card>
      </div>
    );
  }

  if (isLoading || !draft) {
    return <div className="p-8 text-sm text-muted-foreground">Lade Konfiguration …</div>;
  }

  const update = <K extends keyof InstanceConfig>(k: K, v: InstanceConfig[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  const updateIndustry = <K extends keyof IndustryConfig>(k: K, v: IndustryConfig[K]) =>
    setDraft((d) => (d ? { ...d, industryConfig: { ...d.industryConfig, [k]: v } } : d));

  const finish = async () => {
    if (!orgId || !draft) return;
    const name = draft.instanceName.trim();
    if (name.length < 2) { toast.error("Instanz-Name zu kurz (min. 2 Zeichen)"); setStep(1); return; }
    if (name.length > 60) { toast.error("Instanz-Name zu lang (max. 60 Zeichen)"); setStep(1); return; }
    const stages = draft.industryConfig.pipelineStages;
    if (stages.length < 2) { toast.error("Mindestens 2 Pipeline-Stufen erforderlich"); setStep(3); return; }
    if (stages.length > 12) { toast.error("Maximal 12 Pipeline-Stufen"); setStep(3); return; }
    if (new Set(stages.map((s) => s.toLowerCase().trim())).size !== stages.length) {
      toast.error("Pipeline-Stufen müssen eindeutig sein"); setStep(3); return;
    }
    if (stages.some((s) => s.trim().length === 0 || s.length > 40)) {
      toast.error("Stufen-Namen: 1–40 Zeichen"); setStep(3); return;
    }
    const prompt = draft.industryConfig.callIntelligencePrompt.trim();
    if (prompt.length < 20) { toast.error("KI-Prompt zu kurz (min. 20 Zeichen)"); setStep(4); return; }
    if (prompt.length > 4000) { toast.error("KI-Prompt zu lang (max. 4000 Zeichen)"); setStep(4); return; }
    const keyRe = /^[a-z][a-z0-9_]{0,39}$/;
    const badField = draft.industryConfig.leadFieldSchema.find((f) => !keyRe.test(f.key));
    if (badField) { toast.error(`Ungültiger Feld-Key: "${badField.key}" (a-z, 0-9, _; mit Buchstabe beginnen)`); setStep(5); return; }
    setSaving(true);
    try {
      // Pipeline zuerst materialisieren — wenn das fehlschlägt, bleibt der Wizard erreichbar.
      const sync = await materializeDefaultPipeline(orgId, stages);
      await saveInstanceConfig(orgId, { ...draft, instanceName: name, onboardingDone: true });
      await qc.invalidateQueries({ queryKey: ["instance-config", orgId] });
      await qc.invalidateQueries({ queryKey: ["pipelines"] });
      await qc.invalidateQueries({ queryKey: ["pipeline-stages"] });
      toast.success(`Instanz konfiguriert (${sync.inserted} neu, ${sync.updated} aktualisiert)`);
      navigate({ to: "/" });
    } catch (e) {
      toast.error((e as Error).message ?? "Speichern fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  };

  const next = () => (step < STEPS.length ? setStep(step + 1) : finish());
  const prev = () => step > 1 && setStep(step - 1);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Sparkles className="h-4 w-4" />
          Schritt {step} von {STEPS.length}
        </div>
        <h1 className="mt-1 font-serif text-2xl">{STEPS[step - 1].title}</h1>
        <p className="text-sm text-muted-foreground">{STEPS[step - 1].desc}</p>
        <div className="mt-4 h-2 rounded-full bg-muted overflow-hidden">
          <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <Card className="p-6 space-y-5">
        {step === 1 && (
          <>
            <div>
              <Label>Instanz-Name</Label>
              <Input value={draft.instanceName} onChange={(e) => update("instanceName", e.target.value)} placeholder="Acme CRM" />
            </div>
            <div>
              <Label>Untertitel (optional)</Label>
              <Input value={draft.instanceSubtitle ?? ""} onChange={(e) => update("instanceSubtitle", e.target.value)} placeholder="Sales Control Center" />
            </div>
            <div>
              <Label>App-Titel im Browser</Label>
              <Input value={draft.brandAppTitle} onChange={(e) => update("brandAppTitle", e.target.value)} />
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label>Primärfarbe</Label>
                <div className="flex gap-2">
                  <Input type="color" value={draft.brandColorPrimary} onChange={(e) => update("brandColorPrimary", e.target.value)} className="h-10 w-16 p-1" />
                  <Input value={draft.brandColorPrimary} onChange={(e) => update("brandColorPrimary", e.target.value)} />
                </div>
              </div>
              <div>
                <Label>Akzentfarbe</Label>
                <div className="flex gap-2">
                  <Input type="color" value={draft.brandColorAccent} onChange={(e) => update("brandColorAccent", e.target.value)} className="h-10 w-16 p-1" />
                  <Input value={draft.brandColorAccent} onChange={(e) => update("brandColorAccent", e.target.value)} />
                </div>
              </div>
            </div>
            <div>
              <Label>Logo</Label>
              <LogoUploader orgId={orgId!} value={draft.brandLogoUrl} onChange={(v) => update("brandLogoUrl", v)} />
            </div>
          </>
        )}

        {step === 3 && (
          <StagesEditor stages={draft.industryConfig.pipelineStages} onChange={(v) => updateIndustry("pipelineStages", v)} />
        )}

        {step === 4 && (
          <>
            <div>
              <Label>Call-Intelligence-Prompt</Label>
              <Textarea
                rows={6}
                value={draft.industryConfig.callIntelligencePrompt}
                onChange={(e) => updateIndustry("callIntelligencePrompt", e.target.value)}
              />
            </div>
            <ListEditor
              label="Häufige Einwände"
              values={draft.industryConfig.objectionTypes}
              onChange={(v) => updateIndustry("objectionTypes", v)}
              placeholder="z. B. Preis"
            />
            <Button variant="ghost" size="sm" onClick={() => updateIndustry("callIntelligencePrompt", DEFAULT_INDUSTRY_CONFIG.callIntelligencePrompt)}>
              Auf Standard zurücksetzen
            </Button>
          </>
        )}

        {step === 5 && (
          <>
            <FieldsEditor
              fields={draft.industryConfig.leadFieldSchema}
              onChange={(v) => updateIndustry("leadFieldSchema", v)}
            />
            <div className="rounded border border-primary/30 bg-primary/5 p-3 text-sm">
              <div className="font-medium mb-1">Nach dem Setup: Persönliche Verbindungen</div>
              <p className="text-muted-foreground text-xs">
                Jeder User verbindet danach im Profil seine eigenen Tools (Google Mail, Kalender, Calendly).
                Die Buttons dafür findest du unter <code className="text-xs">/profile</code>.
              </p>
            </div>
            <div className="rounded border border-accent/30 bg-accent/5 p-3 text-sm">
              <div className="font-medium mb-1">KI-Modi & API-Keys (optional)</div>
              <p className="text-muted-foreground text-xs">
                Die KI läuft sofort über das Lovable-Gateway. Unter{" "}
                <code className="text-xs">/admin/ai-settings</code> kannst du pro Modul den Modus
                (DSGVO / Balanced / Performance) wählen, eigene Org-API-Keys (OpenAI, Anthropic,
                Mistral) hinterlegen und Kosten überwachen. Persönliche Keys verwaltet jeder User
                im Profil unter „Persönliche KI-API-Keys".
              </p>
            </div>
            <div className="rounded border border-muted-foreground/30 bg-muted/30 p-3 text-sm">
              <div className="font-medium mb-1">Telefonie-Anbindung (optional)</div>
              <p className="text-muted-foreground text-xs">
                Unter <code className="text-xs">/admin/telephony</code> verbindest du Twilio, Telnyx,
                Placetel, Sipgate oder einen generischen Provider. Hinweis: Live-Coaching während
                des Telefonats benötigt einen Anbieter mit Echtzeit-Audio-Stream
                (Twilio Media Streams oder Telnyx). Klassische CTI-Anbieter wie Placetel und
                Sipgate liefern nur Post-Call-Auswertung (Aufnahme + Transkript nach Gesprächsende).
              </p>
            </div>
          </>
        )}

        <div className="flex items-center justify-between pt-4 border-t">
          <Button variant="outline" onClick={prev} disabled={step === 1 || saving}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Zurück
          </Button>
          <Button onClick={next} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : step === STEPS.length ? <Check className="h-4 w-4 mr-1" /> : <ArrowRight className="h-4 w-4 mr-1" />}
            {step === STEPS.length ? "Setup abschließen" : "Weiter"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function ListEditor({ label, values, onChange, placeholder }: { label: string; values: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState("");
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-2">
        {values.map((v, i) => (
          <Badge key={`${v}-${i}`} variant="outline">
            {v}
            <button onClick={() => onChange(values.filter((_, idx) => idx !== i))} className="ml-2 hover:text-destructive">
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder}
          onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) { onChange([...values, draft.trim()]); setDraft(""); } }}
        />
        <Button variant="outline" onClick={() => { if (draft.trim()) { onChange([...values, draft.trim()]); setDraft(""); } }}>+</Button>
      </div>
    </div>
  );
}
