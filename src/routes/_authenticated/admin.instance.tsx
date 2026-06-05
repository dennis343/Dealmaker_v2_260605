// Phase 4 — Admin UI für Instanz-Konfiguration.
// Erlaubt nachträgliches Bearbeiten aller Wizard-Felder + Modul-Übersicht.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { loadInstanceConfig, saveInstanceConfig, type InstanceConfig } from "@/lib/instanceConfig";
import { MODULE_META } from "@/module.config";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Save, Sparkles, RotateCcw, GitBranch } from "lucide-react";
import { LogoUploader } from "@/components/LogoUploader";
import { StagesEditor, FieldsEditor } from "@/components/instance/InstanceEditors";
import { materializeDefaultPipeline } from "@/lib/pipelineSync";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/instance")({
  component: AdminInstancePage,
  head: () => ({ meta: [{ title: "Instanz-Konfiguration" }] }),
});

function AdminInstancePage() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const canManage = hasPermission("manage_system_settings");
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [draft, setDraft] = useState<InstanceConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const { data, refetch, isLoading } = useQuery({
    queryKey: ["instance-config", orgId],
    enabled: !!orgId && canManage,
    queryFn: () => loadInstanceConfig(orgId!, true),
  });

  useEffect(() => {
    if (data) setDraft({ ...data });
  }, [data]);

  const modulesQ = useQuery({
    queryKey: ["module-status", orgId],
    enabled: !!orgId && canManage,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("module_status")
        .select("module_key, version, locked, installed_at, status")
        .eq("organization_id", orgId!);
      if (error) throw error;
      return data ?? [];
    },
  });

  const objectionsText = useMemo(() => draft?.industryConfig.objectionTypes.join(", ") ?? "", [draft]);

  if (!canManage) {
    return <Card className="p-6 text-sm text-muted-foreground">Nur Admins mit „manage_system_settings" haben Zugriff.</Card>;
  }
  if (isLoading || !draft) return <div className="text-sm text-muted-foreground">Lade …</div>;

  const update = <K extends keyof InstanceConfig>(k: K, v: InstanceConfig[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  const save = async () => {
    if (!orgId || !draft) return;
    setSaving(true);
    try {
      await saveInstanceConfig(orgId, draft);
      await qc.invalidateQueries({ queryKey: ["instance-config", orgId] });
      toast.success("Instanz-Konfiguration gespeichert");
      refetch();
    } catch (e) {
      toast.error((e as Error).message ?? "Speichern fehlgeschlagen");
    } finally { setSaving(false); }
  };

  const restartWizard = async () => {
    if (!orgId) return;
    await saveInstanceConfig(orgId, { onboardingDone: false });
    await qc.invalidateQueries({ queryKey: ["instance-config", orgId] });
    toast.success("Wizard zurückgesetzt");
    navigate({ to: "/onboarding" });
  };

  const syncPipeline = async () => {
    if (!orgId || !draft) return;
    if (draft.industryConfig.pipelineStages.length < 2) {
      toast.error("Mindestens 2 Stages erforderlich"); return;
    }
    setSyncing(true);
    try {
      const res = await materializeDefaultPipeline(orgId, draft.industryConfig.pipelineStages);
      await qc.invalidateQueries({ queryKey: ["pipelines"] });
      await qc.invalidateQueries({ queryKey: ["pipeline-stages"] });
      const parts = [`${res.inserted} neu`, `${res.updated} aktualisiert`, `${res.kept} unverändert`];
      if (res.skippedDeletes > 0) parts.push(`${res.skippedDeletes} mit Deals nicht gelöscht`);
      toast.success(`Pipeline synchronisiert: ${parts.join(", ")}`);
    } catch (e) {
      toast.error((e as Error).message ?? "Sync fehlgeschlagen");
    } finally { setSyncing(false); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-serif text-xl">Instanz-Konfiguration</h2>
          <p className="text-sm text-muted-foreground">Branding, Pipeline, KI-Prompts und Lead-Felder dieser Instanz.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={draft.onboardingDone ? "default" : "secondary"}>
            {draft.onboardingDone ? "Setup abgeschlossen" : "Setup offen"}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link to="/onboarding"><Sparkles className="h-4 w-4 mr-1" /> Wizard öffnen</Link>
          </Button>
          <Button variant="ghost" size="sm" onClick={restartWizard}>
            <RotateCcw className="h-4 w-4 mr-1" /> Setup zurücksetzen
          </Button>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <h3 className="font-medium">Identität & Branding</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <Label>Instanz-Name</Label>
            <Input value={draft.instanceName} onChange={(e) => update("instanceName", e.target.value)} />
          </div>
          <div>
            <Label>Untertitel</Label>
            <Input value={draft.instanceSubtitle ?? ""} onChange={(e) => update("instanceSubtitle", e.target.value)} />
          </div>
          <div>
            <Label>App-Titel (Browser)</Label>
            <Input value={draft.brandAppTitle} onChange={(e) => update("brandAppTitle", e.target.value)} />
          </div>
          <div>
            <Label>Plan</Label>
            <Input value={draft.plan} readOnly disabled className="bg-muted/40 cursor-not-allowed" />
            <p className="text-[11px] text-muted-foreground mt-1">Wird durch das Abonnement gesetzt und kann hier nicht geändert werden.</p>
          </div>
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
          <div className="sm:col-span-2">
            <Label>Logo</Label>
            <LogoUploader orgId={orgId!} value={draft.brandLogoUrl} onChange={(v) => update("brandLogoUrl", v)} />
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h3 className="font-medium">Vertriebsprozess & KI</h3>
        <StagesEditor
          stages={draft.industryConfig.pipelineStages}
          onChange={(v) => update("industryConfig", { ...draft.industryConfig, pipelineStages: v })}
        />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={syncPipeline} disabled={syncing}>
            <GitBranch className="h-4 w-4 mr-1" /> {syncing ? "Synchronisiere …" : "In Standard-Pipeline übernehmen"}
          </Button>
          <p className="text-xs text-muted-foreground">Schreibt Stages in `pipelines`/`pipeline_stages`. Stages mit aktiven Deals werden nicht gelöscht.</p>
        </div>
        <div>
          <Label>Häufige Einwände (kommagetrennt)</Label>
          <Input
            value={objectionsText}
            onChange={(e) =>
              update("industryConfig", {
                ...draft.industryConfig,
                objectionTypes: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
              })
            }
          />
        </div>
        <div>
          <Label>Call-Intelligence-Prompt</Label>
          <Textarea
            rows={5}
            value={draft.industryConfig.callIntelligencePrompt}
            onChange={(e) => update("industryConfig", { ...draft.industryConfig, callIntelligencePrompt: e.target.value })}
          />
        </div>
      </Card>

      <Card className="p-5 space-y-3">
        <FieldsEditor
          fields={draft.industryConfig.leadFieldSchema}
          onChange={(v) => update("industryConfig", { ...draft.industryConfig, leadFieldSchema: v })}
        />
      </Card>

      <Card className="p-5 space-y-3">
        <h3 className="font-medium">Module dieser Instanz</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {(modulesQ.data ?? []).map((m) => {
            const meta = MODULE_META[m.module_key] ?? { label: m.module_key, desc: "" };
            return (
              <div key={m.module_key} className="rounded border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{meta.label}</span>
                  <Badge variant="outline" className="text-xs">v{m.version ?? "—"}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">{meta.desc}</p>
                <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant={m.status === "healthy" ? "default" : "secondary"} className="text-[10px]">{m.status ?? "—"}</Badge>
                  {m.locked && <Badge variant="secondary" className="text-[10px]">gesperrt</Badge>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div className="flex justify-end">
        <Button onClick={save} disabled={saving}>
          <Save className="h-4 w-4 mr-1" /> {saving ? "Speichere …" : "Konfiguration speichern"}
        </Button>
      </div>
    </div>
  );
}
