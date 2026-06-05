import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { History, RefreshCw, ChevronDown, ChevronRight, CheckCircle2, AlertTriangle, XCircle, SkipForward } from "lucide-react";
import { toast } from "sonner";
import { listAutomationRuns, executePhaseAutomations } from "@/lib/automations.functions";

type Props = { dealId: string };
type Filter = "all" | "completed" | "partial_success" | "skipped" | "failed";

const STATUS_CFG: Record<string, { label: string; icon: any; cls: string }> = {
  completed: { label: "Erfolgreich", icon: CheckCircle2, cls: "text-emerald-600" },
  partial_success: { label: "Teil­erfolg", icon: AlertTriangle, cls: "text-amber-600" },
  skipped: { label: "Übersprungen", icon: SkipForward, cls: "text-muted-foreground" },
  failed: { label: "Fehler", icon: XCircle, cls: "text-destructive" },
  running: { label: "Läuft …", icon: RefreshCw, cls: "text-cyan-600" },
};

export function AutomationRunHistory({ dealId }: Props) {
  const qc = useQueryClient();
  const list = useServerFn(listAutomationRuns);
  const run = useServerFn(executePhaseAutomations);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const { data, isLoading } = useQuery({
    queryKey: ["automation-runs", dealId],
    queryFn: async () => await list({ data: { dealId } }),
  });
  const runs: any[] = (data as any)?.runs ?? [];
  const filtered = filter === "all" ? runs : runs.filter((r) => r.status === filter);

  const rerunMut = useMutation({
    mutationFn: async (r: any) =>
      await run({ data: { dealId, stageId: r.pipeline_phase_automations?.stage_id, manual: true, automationId: r.automation_id } }),
    onSuccess: (res: any) => {
      const ex = res?.executions?.[0];
      if (!ex) toast.info("Nichts ausgelöst");
      else if (ex.status === "executed" || ex.status === "completed") toast.success("Erneut ausgeführt");
      else if (ex.status === "skipped") toast.info(`Übersprungen: ${ex.reason ?? "—"}`);
      else toast.error(`Fehler: ${ex.error ?? "unbekannt"}`);
      qc.invalidateQueries({ queryKey: ["automation-runs", dealId] });
      qc.invalidateQueries({ queryKey: ["timeline", dealId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  if (isLoading) return null;
  if (runs.length === 0) return null;

  const counts = {
    all: runs.length,
    completed: runs.filter((r) => r.status === "completed").length,
    partial_success: runs.filter((r) => r.status === "partial_success").length,
    skipped: runs.filter((r) => r.status === "skipped").length,
    failed: runs.filter((r) => r.status === "failed").length,
  };

  return (
    <Card className="p-4 sm:p-5 lg:col-span-2">
      <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
        <h2 className="font-serif text-lg flex items-center gap-2">
          <History className="h-4 w-4 text-cyan-600" /> Automation-Historie
        </h2>
        <div className="flex flex-wrap gap-1">
          {(["all", "completed", "partial_success", "skipped", "failed"] as Filter[]).map((f) => (
            <Button
              key={f} size="sm"
              variant={filter === f ? "secondary" : "ghost"}
              className="h-7 px-2 text-xs"
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "Alle" : STATUS_CFG[f]?.label ?? f}
              <span className="ml-1 text-muted-foreground">({(counts as any)[f]})</span>
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">Keine Einträge in dieser Ansicht.</p>
      ) : (
        <ul className="divide-y">
          {filtered.map((r) => {
            const cfg = STATUS_CFG[r.status] ?? STATUS_CFG.skipped;
            const Icon = cfg.icon;
            const isOpen = !!expanded[r.id];
            return (
              <li key={r.id} className="py-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <button
                    type="button"
                    className="flex items-start gap-2 text-left flex-1 min-w-0"
                    onClick={() => setExpanded({ ...expanded, [r.id]: !isOpen })}
                  >
                    {isOpen ? <ChevronDown className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />}
                    <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${cfg.cls}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap text-sm">
                        <span className="font-medium break-words">
                          {r.pipeline_phase_automations?.name ?? "Automation"}
                        </span>
                        <Badge variant="outline" className="text-xs">{cfg.label}</Badge>
                        <Badge variant="secondary" className="text-xs">
                          {r.trigger_type === "on_enter_phase" ? "Bei Eintritt" : r.trigger_type === "stale_in_phase" ? "Stale" : r.trigger_type}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {new Date(r.executed_at ?? r.created_at).toLocaleString("de-DE")}
                      </p>
                    </div>
                  </button>
                  {r.automation_id && r.pipeline_phase_automations?.stage_id && (
                    <Button
                      size="sm" variant="outline"
                      className="w-full sm:w-auto min-h-[36px] shrink-0"
                      disabled={rerunMut.isPending}
                      onClick={() => rerunMut.mutate(r)}
                    >
                      <RefreshCw className="h-3 w-3 mr-1" /> Erneut ausführen
                    </Button>
                  )}
                </div>
                {isOpen && (
                  <div className="mt-2 ml-6 text-xs space-y-1 rounded border bg-muted/30 p-2">
                    {r.email_status && <div><span className="text-muted-foreground">E-Mail:</span> {r.email_status}</div>}
                    {r.video_status && <div><span className="text-muted-foreground">Video:</span> {r.video_status}</div>}
                    {r.task_status && <div><span className="text-muted-foreground">Aufgabe:</span> {r.task_status}</div>}
                    {r.error_message && <div className="text-destructive">Fehler: {r.error_message}</div>}
                    {r.details?.skipped_reason && <div>Grund: {r.details.skipped_reason}</div>}
                    {r.details?.job_id && <div className="text-muted-foreground">Job: {String(r.details.job_id).slice(0, 8)}…</div>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
