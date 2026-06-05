import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CheckCircle2, AlertTriangle, Trash2, RotateCcw, PlayCircle, AlertCircle } from "lucide-react";
import {
  getGa4MappingOverview, upsertGa4Mapping, deleteGa4Mapping, saveGa4Credentials,
  saveGa4Settings, getGa4QueueStats, listGa4QueueEntries, retryGa4QueueEntry,
  retryAllFailedGa4Events, triggerGa4TestEvent,
} from "@/lib/ga4-mapping.functions";

export const Route = createFileRoute("/_authenticated/admin/ga4-mapping")({
  component: Ga4MappingPage,
});

const EVENT_LABELS: Record<string, string> = {
  generate_lead: "generate_lead — Lead hat sich gemeldet",
  qualify_lead: "qualify_lead — passt zu euren Kriterien",
  disqualify_lead: "disqualify_lead — passt nicht",
  working_lead: "working_lead — aktiver Kontakt",
  close_convert_lead: "close_convert_lead — Abschluss",
  close_unconvert_lead: "close_unconvert_lead — kein Abschluss",
};

const VALUE_FIELDS = [
  { value: "__none__", label: "— kein Wert übergeben —" },
  { value: "debt_amount", label: "debt_amount (Forderungshöhe)" },
];

type Ga4EventName = "generate_lead" | "qualify_lead" | "disqualify_lead" | "working_lead" | "close_convert_lead" | "close_unconvert_lead";
type UpsertPayload = { pipelineId: string | null; stageId: string; ga4EventName: Ga4EventName; customEventName?: string | null; valueField: string | null; currency: string; sendToGa4: boolean; sendToGads: boolean };

function Ga4MappingPage() {
  const qc = useQueryClient();
  const load = useServerFn(getGa4MappingOverview);
  const upsert = useServerFn(upsertGa4Mapping);
  const remove = useServerFn(deleteGa4Mapping);
  const saveCreds = useServerFn(saveGa4Credentials);
  const saveSettings = useServerFn(saveGa4Settings);
  const loadStats = useServerFn(getGa4QueueStats);
  const loadQueue = useServerFn(listGa4QueueEntries);
  const retryOne = useServerFn(retryGa4QueueEntry);
  const retryAll = useServerFn(retryAllFailedGa4Events);
  const triggerTest = useServerFn(triggerGa4TestEvent);

  const { data, isLoading } = useQuery({ queryKey: ["ga4-mapping"], queryFn: () => load() });
  const { data: stats } = useQuery({ queryKey: ["ga4-stats"], queryFn: () => loadStats({ data: { days: 30 } }), refetchInterval: 15000 });
  const [queueStatus, setQueueStatus] = useState<"all" | "pending" | "sent" | "failed">("failed");
  const { data: queue } = useQuery({
    queryKey: ["ga4-queue", queueStatus],
    queryFn: () => loadQueue({ data: { status: queueStatus, limit: 50 } }),
    refetchInterval: 15000,
  });

  const [pipelineId, setPipelineId] = useState<string | "all">("all");
  const [measurementId, setMeasurementId] = useState("");
  const [apiSecret, setApiSecret] = useState("");

  // Settings form state
  const [propertyId, setPropertyId] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState(5);
  const [backoffCsv, setBackoffCsv] = useState("60,300,900,3600,14400");
  const [testStageId, setTestStageId] = useState<string>("");

  useEffect(() => {
    if (data?.settings) {
      setPropertyId(data.settings.property_id ?? "");
      setEnabled(data.settings.enabled !== false);
      setMaxAttempts(data.settings.max_attempts ?? 5);
      const arr = (data.settings.retry_backoff_seconds as number[] | undefined) ?? [60, 300, 900, 3600, 14400];
      setBackoffCsv(arr.join(","));
    }
  }, [data?.settings]);

  const upsertMut = useMutation({
    mutationFn: (v: UpsertPayload) => upsert({ data: v }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ga4-mapping"] }); toast.success("Mapping gespeichert"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const deleteMut = useMutation({
    mutationFn: (stageId: string) => remove({ data: { stageId } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ga4-mapping"] }); toast.success("Mapping entfernt"); },
  });
  const credMut = useMutation({
    mutationFn: () => saveCreds({ data: { measurementId, apiSecret } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ga4-mapping"] }); setApiSecret(""); toast.success("GA4-Zugang gespeichert"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const settingsMut = useMutation({
    mutationFn: () => {
      const backoff = backoffCsv.split(",").map(s => parseInt(s.trim(), 10)).filter(n => Number.isFinite(n) && n > 0);
      return saveSettings({ data: {
        propertyId: propertyId.trim() || null,
        enabled,
        maxAttempts,
        retryBackoffSeconds: backoff.length ? backoff : [60, 300, 900, 3600, 14400],
      }});
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ga4-mapping"] }); toast.success("Einstellungen gespeichert"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const retryOneMut = useMutation({
    mutationFn: (queueId: string) => retryOne({ data: { queueId } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["ga4-queue"] }); qc.invalidateQueries({ queryKey: ["ga4-stats"] }); toast.success("Erneuter Versuch ausgelöst"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const retryAllMut = useMutation({
    mutationFn: () => retryAll({}),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["ga4-queue"] }); qc.invalidateQueries({ queryKey: ["ga4-stats"] }); toast.success(`${r.requeued} Events neu eingereiht (${r.result.sent} erfolgreich, ${r.result.failed} weiterhin Fehler)`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const testMut = useMutation({
    mutationFn: () => triggerTest({ data: { stageId: testStageId } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["ga4-queue"] });
      qc.invalidateQueries({ queryKey: ["ga4-stats"] });
      if (!r.ok) toast.error(r.message ?? "Test fehlgeschlagen");
      else toast.success(`Test-Event gesendet (verarbeitet: ${r.result?.processed ?? 0}, ok: ${r.result?.sent ?? 0}, Fehler: ${r.result?.failed ?? 0})`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || !data) {
    return <div className="p-6 space-y-4"><Skeleton className="h-32" /><Skeleton className="h-64" /></div>;
  }

  const filteredStages = data.stages.filter((s) => pipelineId === "all" || s.pipeline_id === pipelineId);
  const mappingByStage = new Map(data.mappings.map((m) => [m.stage_id, m]));
  const mappedStages = data.stages.filter((s) => mappingByStage.has(s.id));

  return (
    <div className="p-6 space-y-6 max-w-6xl">
      <div>
        <h1 className="text-2xl font-semibold">GA4 Pipeline-Events</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Wenn ein Lead eine Pipeline-Stufe erreicht, sendet Dealmaker automatisch ein Event an Google Analytics —
          damit Google deinen kompletten Funnel sieht, nicht nur den Erstkontakt.
        </p>
      </div>

      <Tabs defaultValue="setup">
        <TabsList>
          <TabsTrigger value="setup">Verbindung &amp; Einstellungen</TabsTrigger>
          <TabsTrigger value="mapping">Stage-Mapping</TabsTrigger>
          <TabsTrigger value="monitor">
            Monitoring
            {stats && stats.failed > 0 && (
              <Badge variant="destructive" className="ml-2 h-4 text-[10px] px-1.5">{stats.failed}</Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* === Verbindung & Settings === */}
        <TabsContent value="setup" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                GA4 Verbindung
                {data.hasCredentials
                  ? <Badge variant="secondary" className="gap-1"><CheckCircle2 className="h-3 w-3" /> verbunden</Badge>
                  : <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> nicht konfiguriert</Badge>}
              </CardTitle>
              <CardDescription>
                GA4 Admin → Property → Data Streams → Stream → Measurement Protocol API secrets → Create.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <Label>Measurement ID</Label>
                  <Input placeholder={data.measurementId ?? "G-XXXXXXXXXX"} value={measurementId} onChange={(e) => setMeasurementId(e.target.value)} />
                </div>
                <div>
                  <Label>API Secret</Label>
                  <Input type="password" placeholder={data.hasCredentials ? "•••••••• (gespeichert)" : ""} value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} />
                </div>
              </div>
              <Button onClick={() => credMut.mutate()} disabled={!measurementId || !apiSecret || credMut.isPending}>
                {credMut.isPending ? "Speichere…" : "Zugang speichern"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Einstellungen für diese Organisation</CardTitle>
              <CardDescription>
                Property-ID dient zur Identifikation; die Auslieferung erfolgt über die Measurement-ID.
                Mit „Aktiv" lässt sich der gesamte GA4-Versand jederzeit zentral abschalten.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <Label>GA4 Property-ID (numerisch)</Label>
                  <Input placeholder="z. B. 312345678" value={propertyId} onChange={(e) => setPropertyId(e.target.value)} />
                </div>
                <div className="flex items-end gap-3">
                  <div className="flex items-center gap-2 h-10">
                    <Switch checked={enabled} onCheckedChange={setEnabled} id="ga4-enabled" />
                    <Label htmlFor="ga4-enabled">GA4-Versand aktiv</Label>
                  </div>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <Label>Max. Wiederholversuche</Label>
                  <Input type="number" min={1} max={15} value={maxAttempts} onChange={(e) => setMaxAttempts(parseInt(e.target.value, 10) || 5)} />
                </div>
                <div>
                  <Label>Backoff (Sekunden, komma-getrennt)</Label>
                  <Input value={backoffCsv} onChange={(e) => setBackoffCsv(e.target.value)} placeholder="60,300,900,3600,14400" />
                </div>
              </div>
              <Button onClick={() => settingsMut.mutate()} disabled={settingsMut.isPending}>
                {settingsMut.isPending ? "Speichere…" : "Einstellungen speichern"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><PlayCircle className="h-4 w-4" /> Test-Trigger</CardTitle>
              <CardDescription>
                Simuliert einen Stage-Wechsel und sendet das Event im GA4-Debug-Modus (kein Live-Conversion-Eintrag).
                Verwendet den jüngsten Deal dieser Organisation.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
                <div>
                  <Label>Stage</Label>
                  <Select value={testStageId} onValueChange={setTestStageId}>
                    <SelectTrigger><SelectValue placeholder="Stage mit Mapping wählen…" /></SelectTrigger>
                    <SelectContent>
                      {mappedStages.length === 0 && <div className="px-2 py-1 text-xs text-muted-foreground">Erst Mapping anlegen.</div>}
                      {mappedStages.map((s) => {
                        const m = mappingByStage.get(s.id);
                        return <SelectItem key={s.id} value={s.id}>{s.name} → {m?.custom_event_name || m?.ga4_event_name}</SelectItem>;
                      })}
                    </SelectContent>
                  </Select>
                </div>
                <Button onClick={() => testMut.mutate()} disabled={!testStageId || !data.hasCredentials || testMut.isPending}>
                  {testMut.isPending ? "Sende…" : "Test-Event auslösen"}
                </Button>
              </div>
              {!data.hasCredentials && (
                <p className="text-xs text-muted-foreground flex items-center gap-1"><AlertCircle className="h-3 w-3" /> GA4-Zugang muss zuerst konfiguriert werden.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* === Mapping === */}
        <TabsContent value="mapping" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Stage → GA4-Event Mapping</CardTitle>
              <CardDescription>
                Pro Pipeline-Stufe genau ein Event. Optional ein eigener Event-Name (überschreibt das Standard-Event).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <Label className="text-xs">Pipeline:</Label>
                <Select value={pipelineId} onValueChange={(v) => setPipelineId(v as string)}>
                  <SelectTrigger className="w-72"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle Pipelines</SelectItem>
                    {data.pipelines.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="border rounded-md divide-y">
                <div className="grid grid-cols-12 gap-2 px-3 py-2 text-xs font-medium text-muted-foreground bg-muted/40">
                  <div className="col-span-2">Pipeline-Stufe</div>
                  <div className="col-span-3">GA4-Event</div>
                  <div className="col-span-3">Eigener Event-Name</div>
                  <div className="col-span-2">Wert-Feld</div>
                  <div className="col-span-1 text-center">Aktiv</div>
                  <div className="col-span-1"></div>
                </div>
                {filteredStages.map((stage) => {
                  const m = mappingByStage.get(stage.id) as undefined | { ga4_event_name: string; value_field: string | null; send_to_ga4?: boolean; send_to_gads?: boolean; currency?: string | null; custom_event_name?: string | null };
                  const currentEvent = m?.ga4_event_name ?? "";
                  const currentValue = m?.value_field ?? "__none__";
                  const sendActive = m?.send_to_ga4 ?? true;
                  return (
                    <div key={stage.id} className="grid grid-cols-12 gap-2 px-3 py-2 items-center text-sm">
                      <div className="col-span-2 truncate">
                        {stage.name}
                        {stage.is_won_stage && <Badge variant="secondary" className="ml-2 text-[10px]">Gewonnen</Badge>}
                        {stage.is_lost_stage && <Badge variant="secondary" className="ml-2 text-[10px]">Verloren</Badge>}
                      </div>
                      <div className="col-span-3">
                        <Select
                          value={currentEvent}
                          onValueChange={(v) => upsertMut.mutate({
                            pipelineId: stage.pipeline_id, stageId: stage.id,
                            ga4EventName: v as Ga4EventName,
                            customEventName: m?.custom_event_name ?? null,
                            valueField: currentValue === "__none__" ? null : currentValue,
                            currency: "EUR", sendToGa4: sendActive, sendToGads: true,
                          })}
                        >
                          <SelectTrigger><SelectValue placeholder="Nicht gemappt" /></SelectTrigger>
                          <SelectContent>
                            {data.events.map((ev) => <SelectItem key={ev} value={ev}>{EVENT_LABELS[ev]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-3">
                        <CustomEventNameInput
                          disabled={!m}
                          value={m?.custom_event_name ?? ""}
                          onSave={(v) => m && upsertMut.mutate({
                            pipelineId: stage.pipeline_id, stageId: stage.id,
                            ga4EventName: m.ga4_event_name as Ga4EventName,
                            customEventName: v || null,
                            valueField: m.value_field, currency: m.currency ?? "EUR",
                            sendToGa4: sendActive, sendToGads: m.send_to_gads ?? true,
                          })}
                        />
                      </div>
                      <div className="col-span-2">
                        <Select
                          value={currentValue}
                          onValueChange={(v) => m && upsertMut.mutate({
                            pipelineId: stage.pipeline_id, stageId: stage.id,
                            ga4EventName: m.ga4_event_name as Ga4EventName,
                            customEventName: m.custom_event_name ?? null,
                            valueField: v === "__none__" ? null : v,
                            currency: "EUR", sendToGa4: sendActive, sendToGads: true,
                          })}
                          disabled={!m}
                        >
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {VALUE_FIELDS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-1 flex justify-center">
                        <Switch
                          checked={sendActive}
                          disabled={!m}
                          onCheckedChange={(checked) => m && upsertMut.mutate({
                            pipelineId: stage.pipeline_id, stageId: stage.id,
                            ga4EventName: m.ga4_event_name as Ga4EventName,
                            customEventName: m.custom_event_name ?? null,
                            valueField: m.value_field, currency: m.currency ?? "EUR",
                            sendToGa4: checked, sendToGads: m.send_to_gads ?? true,
                          })}
                        />
                      </div>
                      <div className="col-span-1 flex justify-end">
                        {m && (
                          <Button variant="ghost" size="icon" onClick={() => deleteMut.mutate(stage.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredStages.length === 0 && (
                  <div className="p-6 text-center text-sm text-muted-foreground">Keine Stages in dieser Pipeline.</div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* === Monitoring === */}
        <TabsContent value="monitor" className="space-y-4">
          <div className="grid sm:grid-cols-4 gap-3">
            <StatCard label="Gesamt (30 T.)" value={stats?.total ?? 0} />
            <StatCard label="Erfolgreich" value={stats?.sent ?? 0} tone="success" />
            <StatCard label="In Warteschlange" value={stats?.pending ?? 0} tone="muted" />
            <StatCard label="Fehlgeschlagen" value={stats?.failed ?? 0} tone={stats && stats.failed > 0 ? "danger" : "muted"} />
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Event-Queue</CardTitle>
                <CardDescription>
                  Letzte Verarbeitung: {stats?.lastAttemptAt ? new Date(stats.lastAttemptAt).toLocaleString("de-DE") : "—"}.
                  Fehler werden automatisch mit konfigurierbarem Backoff erneut versucht; nach Erreichen der maximalen Versuche
                  bleibt der Status „failed" und kann hier manuell neu gestartet werden.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Select value={queueStatus} onValueChange={(v) => setQueueStatus(v as typeof queueStatus)}>
                  <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle</SelectItem>
                    <SelectItem value="failed">Nur Fehler</SelectItem>
                    <SelectItem value="pending">Wartend</SelectItem>
                    <SelectItem value="sent">Versendet</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" onClick={() => retryAllMut.mutate()} disabled={retryAllMut.isPending || (stats?.failed ?? 0) === 0}>
                  <RotateCcw className="h-3 w-3 mr-1" /> Alle Fehler neu starten
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="border rounded-md divide-y text-sm">
                <div className="grid grid-cols-12 gap-2 px-3 py-2 text-xs font-medium text-muted-foreground bg-muted/40">
                  <div className="col-span-2">Zeit</div>
                  <div className="col-span-2">Event</div>
                  <div className="col-span-1">Status</div>
                  <div className="col-span-1 text-center">Versuche</div>
                  <div className="col-span-1">Wert</div>
                  <div className="col-span-4">Fehler / nächster Versuch</div>
                  <div className="col-span-1"></div>
                </div>
                {(queue?.entries ?? []).map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 px-3 py-2 items-center">
                    <div className="col-span-2 text-xs text-muted-foreground">
                      {new Date(row.created_at as string).toLocaleString("de-DE")}
                    </div>
                    <div className="col-span-2 truncate">
                      {row.ga4_event_name}
                      {row.test_mode && <Badge variant="outline" className="ml-1 text-[9px]">TEST</Badge>}
                    </div>
                    <div className="col-span-1">
                      <StatusBadge status={row.status as string} />
                    </div>
                    <div className="col-span-1 text-center tabular-nums">{row.attempts}</div>
                    <div className="col-span-1 tabular-nums text-xs">
                      {row.event_value != null ? `${row.event_value} ${row.currency ?? ""}` : "—"}
                    </div>
                    <div className="col-span-4 text-xs">
                      {row.status === "failed" && (
                        <div className="text-destructive">
                          <div className="font-medium">Max. Versuche erreicht — manueller Restart nötig.</div>
                          <div className="text-[11px] opacity-80 truncate" title={row.error_message ?? ""}>{row.error_message ?? "—"}</div>
                          <div className="text-[10px] mt-0.5 text-muted-foreground">
                            Eskalation: Measurement-ID/API-Secret und Property-Status in GA4 prüfen.
                          </div>
                        </div>
                      )}
                      {row.status === "pending" && row.next_retry_at && (
                        <div className="text-muted-foreground">
                          Nächster Versuch: {new Date(row.next_retry_at as string).toLocaleString("de-DE")}
                          {row.error_message && <div className="text-[11px] opacity-80 truncate" title={row.error_message}>Letzter Fehler: {row.error_message}</div>}
                        </div>
                      )}
                      {row.status === "sent" && row.last_attempt_at && (
                        <div className="text-muted-foreground">Versendet: {new Date(row.last_attempt_at as string).toLocaleString("de-DE")}</div>
                      )}
                    </div>
                    <div className="col-span-1 flex justify-end">
                      {(row.status === "failed" || row.status === "pending") && (
                        <Button variant="ghost" size="icon" title="Erneut versuchen" onClick={() => retryOneMut.mutate(row.id as string)}>
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
                {(queue?.entries.length ?? 0) === 0 && (
                  <div className="p-6 text-center text-sm text-muted-foreground">Keine Einträge.</div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone?: "success" | "danger" | "muted" }) {
  const cls = tone === "success" ? "text-emerald-600" : tone === "danger" ? "text-destructive" : "text-foreground";
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`text-2xl font-semibold tabular-nums ${cls}`}>{value.toLocaleString("de-DE")}</div>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "sent") return <Badge variant="secondary" className="gap-1 text-[10px]"><CheckCircle2 className="h-3 w-3" /> sent</Badge>;
  if (status === "failed") return <Badge variant="destructive" className="gap-1 text-[10px]"><AlertTriangle className="h-3 w-3" /> failed</Badge>;
  return <Badge variant="outline" className="text-[10px]">{status}</Badge>;
}

function CustomEventNameInput({ value, onSave, disabled }: { value: string; onSave: (v: string) => void; disabled?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  return (
    <Input
      disabled={disabled}
      placeholder="(Standard verwenden)"
      value={v}
      onChange={(e) => setV(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
      onBlur={() => { if (v !== value) onSave(v); }}
      className="h-9"
    />
  );
}
