import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Zap, Play, AlertTriangle, Eye, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { listAutomationsForStage, executePhaseAutomations, previewAutomation } from "@/lib/automations.functions";
import { listMyVideoIntegrations } from "@/lib/video-integrations.functions";

type Props = { dealId: string; stageId: string | null };

export function StageAutomationsCard({ dealId, stageId }: Props) {
  const qc = useQueryClient();
  const list = useServerFn(listAutomationsForStage);
  const run = useServerFn(executePhaseAutomations);
  const preview = useServerFn(previewAutomation);
  const listVideo = useServerFn(listMyVideoIntegrations);
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);

  async function openPreview(automationId: string) {
    setPreviewLoading(automationId);
    try {
      const res = await preview({ data: { automationId, dealId } });
      setPreviewData(res);
    } catch (e: any) { toast.error(e?.message ?? "Vorschau fehlgeschlagen"); }
    finally { setPreviewLoading(null); }
  }

  const { data } = useQuery({
    queryKey: ["stage-automations", stageId],
    queryFn: async () => (stageId ? await list({ data: { stageId } }) : { automations: [] }),
    enabled: !!stageId,
  });

  const { data: vData } = useQuery({
    queryKey: ["my-video-integrations"],
    queryFn: async () => await listVideo(),
  });

  const runMut = useMutation({
    mutationFn: async (automationId: string) =>
      await run({ data: { dealId, stageId: stageId!, manual: true, automationId } }),
    onSuccess: (res: any) => {
      const ex = res?.executions?.[0];
      if (!ex) toast.info("Keine Automation ausgelöst");
      else if (ex.status === "executed") toast.success("Automation ausgeführt");
      else if (ex.status === "skipped") toast.info(`Übersprungen: ${ex.reason ?? "—"}`);
      else toast.error(`Fehler: ${ex.error ?? "unbekannt"}`);
      qc.invalidateQueries({ queryKey: ["timeline", dealId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Fehler beim Ausführen"),
  });

  const automations = (data as any)?.automations ?? [];
  if (!stageId || automations.length === 0) return null;

  const integrations = (vData as any)?.integrations ?? [];
  const hasUsableVideo = integrations.some(
    (i: any) =>
      (i.provider === "manual" && i.manual_meeting_url) ||
      ((i.provider === "zoom" || i.provider === "google_meet") && i.status === "active"),
  );
  const needsVideo = automations.some(
    (a: any) => a.is_active && a.video_action && a.video_action !== "none",
  );
  const showVideoBanner = needsVideo && !hasUsableVideo;

  return (
    <Card className="p-4 sm:p-5 lg:col-span-2">
      <h2 className="font-serif text-lg mb-3 flex items-center gap-2">
        <Zap className="h-4 w-4 text-cyan-600" /> Phasen-Automationen
      </h2>
      {showVideoBanner && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-medium text-amber-900 dark:text-amber-200">
              Kein Video-Dienst verbunden
            </p>
            <p className="text-amber-800/90 dark:text-amber-200/80">
              Mindestens eine Automation soll einen Meeting-Link erzeugen. Verbinde Zoom oder Google
              Meet, oder hinterlege einen manuellen Fallback-Link.{" "}
              <Link to="/profile/video-integrations" className="underline font-medium">
                Jetzt einrichten
              </Link>
            </p>
          </div>
        </div>
      )}
      <ul className="divide-y">
        {automations.map((a: any) => (
          <li
            key={a.id}
            className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 text-sm"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium break-words">{a.name}</span>
                <Badge variant="outline" className="text-xs">
                  {a.trigger_type === "on_enter_phase" ? "Bei Eintritt" : "Wenn Lead zu lange in Phase"}
                </Badge>
                {!a.is_active && <Badge variant="secondary" className="text-xs">inaktiv</Badge>}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 sm:shrink-0">
              <Button
                size="sm" variant="ghost"
                disabled={previewLoading === a.id}
                onClick={() => openPreview(a.id)}
                className="w-full sm:w-auto min-h-[40px]"
              >
                {previewLoading === a.id
                  ? <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                  : <Eye className="h-3 w-3 mr-1" />} Vorschau
              </Button>
              <Button
                size="sm" variant="outline"
                disabled={!a.is_active || runMut.isPending}
                onClick={() => runMut.mutate(a.id)}
                className="w-full sm:w-auto min-h-[40px]"
              >
                <Play className="h-3 w-3 mr-1" /> Jetzt ausführen
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={!!previewData} onOpenChange={(o) => !o && setPreviewData(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="h-4 w-4" /> Vorschau: {previewData?.automation?.name}
            </DialogTitle>
          </DialogHeader>
          {previewData && (
            <div className="space-y-4 text-sm">
              {!previewData.would_run && (
                <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3">
                  <p className="font-medium text-amber-900 dark:text-amber-200 mb-1">Würde übersprungen werden</p>
                  <ul className="list-disc list-inside space-y-0.5 text-xs text-amber-800 dark:text-amber-200/80">
                    {previewData.skips.map((s: any, i: number) => <li key={i}>{s.reason}</li>)}
                  </ul>
                </div>
              )}
              {previewData.video?.action !== "none" && (
                <section>
                  <h4 className="font-medium mb-1">Videocall</h4>
                  <div className="rounded border p-2 text-xs bg-muted/40">
                    {previewData.video.status === "would_create"
                      ? <>Provider: <Badge variant="outline">{previewData.video.provider}</Badge> – Link würde beim Ausführen erzeugt.</>
                      : <span className="text-amber-700 dark:text-amber-300">Kein nutzbarer Video-Dienst – Link kann nicht erzeugt werden.</span>}
                  </div>
                </section>
              )}
              {previewData.email && (
                <section>
                  <h4 className="font-medium mb-1">E-Mail ({previewData.email.template_name})</h4>
                  {previewData.email.error ? (
                    <p className="text-xs text-destructive">{previewData.email.error}</p>
                  ) : (
                    <div className="rounded border divide-y text-xs">
                      <div className="p-2"><span className="text-muted-foreground">An:</span> {previewData.email.to ?? <span className="text-destructive">keine E-Mail-Adresse</span>}</div>
                      <div className="p-2"><span className="text-muted-foreground">Betreff:</span> {previewData.email.subject}</div>
                      <pre className="p-2 whitespace-pre-wrap font-sans">{previewData.email.body}</pre>
                      {previewData.email.missing?.length > 0 && (
                        <div className="p-2 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">
                          Fehlende Variablen: {previewData.email.missing.join(", ")} → wird als Entwurf abgelegt.
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
              {previewData.task && (
                <section>
                  <h4 className="font-medium mb-1">Aufgabe</h4>
                  <div className="rounded border p-2 text-xs">
                    <div>{previewData.task.title}</div>
                    <div className="text-muted-foreground mt-1">
                      Zugewiesen: {previewData.task.assignee}
                      {previewData.task.due_in_days != null && <> · Fällig in {previewData.task.due_in_days} Tagen</>}
                    </div>
                  </div>
                </section>
              )}
              {previewData.notify_owner && (
                <p className="text-xs text-muted-foreground">→ Owner erhält In-App-Benachrichtigung.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewData(null)}>Schließen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
