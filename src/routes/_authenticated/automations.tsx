import { createFileRoute, Outlet, useMatches } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useServerFn } from "@tanstack/react-start";
import { upsertAutomation, deleteAutomation, listAutomationsForStage } from "@/lib/automations.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Plus, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/automations")({
  component: AutomationsPage,
  head: () => ({ meta: [{ title: "Phasen-Automationen" }] }),
});

function AutomationsPage() {
  const matches = useMatches();
  const isChild = matches[matches.length - 1]?.routeId !== "/_authenticated/automations";
  if (isChild) return <Outlet />;
  return (
    <div className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
      <header>
        <h1 className="font-serif text-2xl flex items-center gap-2"><Zap className="h-6 w-6 text-cyan-600" /> Phasen-Automationen</h1>
        <p className="text-sm text-muted-foreground">Lege fest, was automatisch passiert, wenn ein Lead in eine Pipeline-Phase wechselt – z. B. E-Mail mit Videocall-Link senden, Aufgabe erstellen oder Owner benachrichtigen.</p>
      </header>
      <Tabs defaultValue="phases">
        <TabsList className="w-full sm:w-auto overflow-x-auto flex">
          <TabsTrigger value="phases" className="flex-1 sm:flex-none">Automationen pro Phase</TabsTrigger>
          <TabsTrigger value="templates" className="flex-1 sm:flex-none">E-Mail-Vorlagen</TabsTrigger>
        </TabsList>
        <TabsContent value="phases" className="mt-4"><PhaseAutomations /></TabsContent>
        <TabsContent value="templates" className="mt-4"><EmailTemplates /></TabsContent>
      </Tabs>
    </div>
  );
}

function PhaseAutomations() {
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const [stageId, setStageId] = useState<string>("");

  const { data: stages } = useQuery({
    queryKey: ["pipeline-stages", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase.from("pipeline_stages").select("id, name, color, position").eq("organization_id", orgId!).order("position");
      return data ?? [];
    },
  });

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <Label>Phase wählen</Label>
        <Select value={stageId} onValueChange={setStageId}>
          <SelectTrigger className="mt-1.5"><SelectValue placeholder="Pipeline-Phase auswählen …" /></SelectTrigger>
          <SelectContent>
            {(stages ?? []).map((s: any) => (
              <SelectItem key={s.id} value={s.id}>
                <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.name}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Card>
      {stageId && <StageAutomationList stageId={stageId} />}
    </div>
  );
}

function StageAutomationList({ stageId }: { stageId: string }) {
  const qc = useQueryClient();
  const { membership } = useAuth();
  const orgId = membership?.organization_id;
  const list = useServerFn(listAutomationsForStage);
  const upsert = useServerFn(upsertAutomation);
  const del = useServerFn(deleteAutomation);

  const { data, isLoading } = useQuery({
    queryKey: ["automations-stage", stageId],
    queryFn: async () => (await list({ data: { stageId } })) as any,
  });

  const { data: templates } = useQuery({
    queryKey: ["email-templates", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase.from("email_templates").select("id, name, subject_template, body_template").eq("organization_id", orgId!);
      return data ?? [];
    },
  });

  const saveMut = useMutation({
    mutationFn: async (payload: any) => upsert({ data: payload }),
    onSuccess: () => { toast.success("Automation gespeichert"); qc.invalidateQueries({ queryKey: ["automations-stage", stageId] }); },
    onError: (e: any) => toast.error(e?.message ?? "Speichern fehlgeschlagen"),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => del({ data: { id } }),
    onSuccess: () => { toast.success("Gelöscht"); qc.invalidateQueries({ queryKey: ["automations-stage", stageId] }); },
  });

  const automations = (data?.automations ?? []) as any[];

  return (
    <div className="space-y-3">
      {isLoading && <p className="text-sm text-muted-foreground">Wird geladen …</p>}
      {automations.map((a) => (
        <AutomationEditor
          key={a.id}
          stageId={stageId}
          orgId={orgId!}
          automation={a}
          templates={templates ?? []}
          onSave={(p) => saveMut.mutate({ ...p, id: a.id })}
          onDelete={() => { if (confirm("Automation wirklich löschen?")) deleteMut.mutate(a.id); }}
        />
      ))}
      <Button variant="outline" onClick={() => saveMut.mutate({
        organization_id: orgId, stage_id: stageId, name: "Neue Automation",
        is_active: false, trigger_type: "on_enter_phase",
        email_action: "none", video_action: "none",
        skip_if_do_not_contact: true, write_timeline_entry: true,
      })}>
        <Plus className="h-4 w-4 mr-1.5" /> Automation hinzufügen
      </Button>
    </div>
  );
}

function AutomationEditor({ automation, templates, onSave, onDelete }: {
  stageId: string; orgId: string; automation: any; templates: any[];
  onSave: (p: any) => void; onDelete: () => void;
}) {
  const [a, setA] = useState<any>(automation);
  const set = (patch: any) => setA({ ...a, ...patch });

  // Live-Validierung
  const selectedTpl = templates.find((t) => t.id === a.email_template_id);
  const tplBody = `${selectedTpl?.subject_template ?? ""}\n${selectedTpl?.body_template ?? ""}`;
  const usesVideoVar = /\{\{\s*video\.meeting_url\s*\}\}/.test(tplBody);
  const warnings: string[] = [];
  if ((a.email_action === "send" || a.email_action === "draft") && !a.email_template_id) {
    warnings.push("E-Mail-Aktion ist gesetzt, aber keine Vorlage ausgewählt.");
  }
  if (usesVideoVar && (!a.video_action || a.video_action === "none")) {
    warnings.push("Vorlage nutzt {{video.meeting_url}}, aber Video-Aktion ist deaktiviert – die Variable bleibt leer.");
  }
  if (a.video_action === "auto_create" && a.video_provider_preference === "manual") {
    warnings.push('Auto-Create mit Provider „Manueller Link" ist widersprüchlich – wähle Zoom, Meet oder Standard des Owners.');
  }
  if (a.create_task && !a.task_title_template) {
    warnings.push("Aufgabe wird erstellt, aber kein Titel-Template definiert.");
  }
  if (a.trigger_type === "stale_in_phase" && (!a.delay_days || a.delay_days < 1)) {
    warnings.push('Trigger „zu lange in Phase" benötigt eine Anzahl Tage > 0.');
  }

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center gap-3 flex-wrap">
        <Input className="flex-1 min-w-0 sm:min-w-[220px] w-full" value={a.name ?? ""} onChange={(e) => set({ name: e.target.value })} placeholder="Name der Automation" />
        <label className="inline-flex items-center gap-2 text-sm min-h-[40px]">
          <Switch checked={!!a.is_active} onCheckedChange={(v) => set({ is_active: v })} /> Aktiv
        </label>
        <Button size="icon" variant="ghost" className="text-red-600 shrink-0" onClick={onDelete}><Trash2 className="h-4 w-4" /></Button>
      </div>
      {warnings.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs space-y-1">
          <p className="font-medium text-amber-900 dark:text-amber-200">Hinweise zur Konfiguration</p>
          <ul className="list-disc list-inside text-amber-800 dark:text-amber-200/80">
            {warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <Label>Trigger</Label>
          <Select value={a.trigger_type ?? "on_enter_phase"} onValueChange={(v) => set({ trigger_type: v })}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="on_enter_phase">Bei Eintritt in diese Phase</SelectItem>
              <SelectItem value="stale_in_phase">Wenn Lead zu lange in dieser Phase bleibt</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {a.trigger_type === "stale_in_phase" && (
          <div>
            <Label>Tage Verbleib</Label>
            <Input type="number" min={1} className="mt-1" value={a.delay_days ?? 3} onChange={(e) => set({ delay_days: Number(e.target.value) })} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <Label>E-Mail-Aktion</Label>
          <Select value={a.email_action ?? "none"} onValueChange={(v) => set({ email_action: v })}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Keine</SelectItem>
              <SelectItem value="send">Direkt senden</SelectItem>
              <SelectItem value="draft">Als Entwurf vorbereiten</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>E-Mail-Vorlage</Label>
          <Select value={a.email_template_id ?? ""} onValueChange={(v) => set({ email_template_id: v || null })}>
            <SelectTrigger className="mt-1"><SelectValue placeholder="– keine –" /></SelectTrigger>
            <SelectContent>
              {templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Video-Aktion</Label>
          <Select value={a.video_action ?? "none"} onValueChange={(v) => set({ video_action: v })}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Keine</SelectItem>
              <SelectItem value="auto_create">Link automatisch erzeugen</SelectItem>
              <SelectItem value="manual_required">Manuellen Link verwenden</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Provider-Präferenz</Label>
          <Select value={a.video_provider_preference ?? "owner_default"} onValueChange={(v) => set({ video_provider_preference: v })}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="owner_default">Standard des Owners</SelectItem>
              <SelectItem value="google_meet">Google Meet</SelectItem>
              <SelectItem value="zoom">Zoom</SelectItem>
              <SelectItem value="manual">Manueller Link</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <Label>Aufgabe erstellen</Label>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-1">
            <Switch checked={!!a.create_task} onCheckedChange={(v) => set({ create_task: v })} />
            <Input placeholder={'Aufgaben-Titel (z. B. „Termin nachfassen mit {{lead.name}}")'} value={a.task_title_template ?? ""} onChange={(e) => set({ task_title_template: e.target.value })} className="flex-1" />
            <Input type="number" placeholder="Tage" className="w-full sm:w-20" value={a.task_due_in_days ?? ""} onChange={(e) => set({ task_due_in_days: e.target.value ? Number(e.target.value) : null })} />
          </div>
        </div>
        <div>
          <Label>Owner benachrichtigen</Label>
          <div className="flex items-center gap-2 mt-1 h-10">
            <Switch checked={!!a.notify_owner} onCheckedChange={(v) => set({ notify_owner: v })} />
            <span className="text-sm text-muted-foreground">Push-/In-App-Notification</span>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-sm">
        <label className="inline-flex items-center gap-2 min-h-[40px]"><Switch checked={!!a.skip_if_do_not_contact} onCheckedChange={(v) => set({ skip_if_do_not_contact: v })} /> Nicht bei „Do not contact"</label>
        <label className="inline-flex items-center gap-2 min-h-[40px]"><Switch checked={!!a.skip_if_open_task_exists} onCheckedChange={(v) => set({ skip_if_open_task_exists: v })} /> Nicht wenn offene Aufgabe</label>
        <label className="inline-flex items-center gap-2 min-h-[40px]"><Switch checked={!!a.allow_repeat} onCheckedChange={(v) => set({ allow_repeat: v })} /> Wiederholung erlauben</label>
      </div>
      <div className="rounded-lg border p-3 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <Label className="text-sm font-medium">Sende-Fenster (Quiet Hours)</Label>
            <p className="text-xs text-muted-foreground">Außerhalb des Fensters wird die Ausführung automatisch verschoben – keine E-Mails nachts.</p>
          </div>
          <label className="inline-flex items-center gap-2"><Switch checked={!!a.quiet_hours_enabled} onCheckedChange={(v) => set({ quiet_hours_enabled: v })} /> Aktiv</label>
        </div>
        {a.quiet_hours_enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">Ruhe ab</Label>
              <Input type="time" value={a.quiet_hours_start ?? "20:00"} onChange={(e) => set({ quiet_hours_start: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Ruhe bis</Label>
              <Input type="time" value={a.quiet_hours_end ?? "08:00"} onChange={(e) => set({ quiet_hours_end: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Zeitzone</Label>
              <Input value={a.quiet_hours_timezone ?? "Europe/Berlin"} onChange={(e) => set({ quiet_hours_timezone: e.target.value })} placeholder="Europe/Berlin" />
            </div>
          </div>
        )}
        <label className="inline-flex items-center gap-2 text-sm"><Switch checked={!!a.only_business_days_send} onCheckedChange={(v) => set({ only_business_days_send: v })} /> Nur an Werktagen senden (Mo–Fr)</label>
      </div>
      <div className="flex justify-end">
        <Button onClick={() => onSave(a)} className="w-full sm:w-auto">Speichern</Button>
      </div>
    </Card>
  );
}

function EmailTemplates() {
  const qc = useQueryClient();
  const { membership } = useAuth();
  const orgId = membership?.organization_id;

  const { data } = useQuery({
    queryKey: ["email-templates-full", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase.from("email_templates").select("*").eq("organization_id", orgId!).order("name");
      return data ?? [];
    },
  });

  const saveMut = useMutation({
    mutationFn: async (t: any) => {
      if (t.id) {
        const { error } = await supabase.from("email_templates").update({
          name: t.name, subject_template: t.subject_template, body_template: t.body_template, is_active: t.is_active,
        }).eq("id", t.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("email_templates").insert({
          organization_id: orgId!, name: t.name ?? "Neue Vorlage",
          subject_template: t.subject_template ?? "", body_template: t.body_template ?? "", is_active: true,
        } as any);
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success("Vorlage gespeichert"); qc.invalidateQueries({ queryKey: ["email-templates-full", orgId] }); qc.invalidateQueries({ queryKey: ["email-templates", orgId] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("email_templates").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["email-templates-full", orgId] }); },
  });

  return (
    <div className="space-y-3">
      <Card className="p-4 bg-muted/30 text-sm">
        <p className="font-medium">Verfügbare Variablen</p>
        <code className="text-xs block mt-1">{"{{lead.name}} {{lead.email}} {{lead.phone}} {{owner.name}} {{owner.email}} {{video.meeting_url}}"}</code>
      </Card>
      {(data ?? []).map((t: any) => (
        <TemplateCard key={t.id} template={t} onSave={(p) => saveMut.mutate({ ...p, id: t.id })} onDelete={() => { if (confirm("Vorlage löschen?")) deleteMut.mutate(t.id); }} />
      ))}
      <Button variant="outline" onClick={() => saveMut.mutate({ name: "Neue Vorlage", subject_template: "Hallo {{lead.name}}", body_template: "Dein Termin: {{video.meeting_url}}" })}>
        <Plus className="h-4 w-4 mr-1.5" /> Vorlage hinzufügen
      </Button>
    </div>
  );
}

function TemplateCard({ template, onSave, onDelete }: { template: any; onSave: (p: any) => void; onDelete: () => void }) {
  const [t, setT] = useState<any>(template);
  return (
    <Card className="p-4 space-y-2">
      <div className="flex gap-2 items-center">
        <Input value={t.name ?? ""} onChange={(e) => setT({ ...t, name: e.target.value })} className="flex-1" />
        <label className="inline-flex items-center gap-2 text-sm"><Switch checked={!!t.is_active} onCheckedChange={(v) => setT({ ...t, is_active: v })} /> Aktiv</label>
        <Button size="icon" variant="ghost" className="text-red-600" onClick={onDelete}><Trash2 className="h-4 w-4" /></Button>
      </div>
      <Input placeholder="Betreff" value={t.subject_template ?? ""} onChange={(e) => setT({ ...t, subject_template: e.target.value })} />
      <Textarea rows={6} placeholder="Inhalt" value={t.body_template ?? ""} onChange={(e) => setT({ ...t, body_template: e.target.value })} />
      <div className="flex justify-end"><Button onClick={() => onSave(t)}>Speichern</Button></div>
    </Card>
  );
}
