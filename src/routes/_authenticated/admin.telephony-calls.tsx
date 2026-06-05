import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth";
import { useServerFn } from "@tanstack/react-start";
import { CallStateChain, CallLifecycleTimeline } from "@/components/telephony/CallTimeline";
import { getCallTimeline } from "@/lib/telephony-api.functions";

export const Route = createFileRoute("/_authenticated/admin/telephony-calls")({
  component: TelephonyAudit,
});

function fmt(d?: string | null) {
  return d ? new Date(d).toLocaleString("de-DE") : "—";
}
function dur(s?: number | null) {
  if (s == null) return "—";
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function TelephonyAudit() {
  const { hasPermission } = useAuth();
  const allowed = hasPermission("manage_system_settings");
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);

  const { data: calls } = useQuery({
    queryKey: ["telephony_calls_audit"],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("telephony_calls")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: events } = useQuery({
    queryKey: ["telephony_webhook_events"],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("telephony_webhook_events" as any)
        .select("*")
        .order("received_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data as any[]) ?? [];
    },
  });

  const selectedCall = useMemo(
    () => calls?.find((c: any) => c.id === selectedCallId) ?? null,
    [calls, selectedCallId],
  );

  if (!allowed) {
    return (
      <Card className="p-6">
        <p className="text-sm">Keine Berechtigung für Telefonie-Audit.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-2xl">Telefonie-Audit</h2>
        <p className="text-sm text-muted-foreground">
          Alle über die API initiierten Anrufe und eingegangenen Webhook-Events zur Fehleranalyse.
          Klicke auf eine Zeile in „Anrufe", um die technische Debug-Ansicht zu öffnen.
        </p>
      </div>

      <Tabs defaultValue="calls">
        <TabsList>
          <TabsTrigger value="calls">Anrufe ({calls?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="webhooks">Webhook-Events ({events?.length ?? 0})</TabsTrigger>
        </TabsList>

        <TabsContent value="calls">
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left p-3">Provider</th>
                  <th className="text-left p-3">Call-ID</th>
                  <th className="text-left p-3">Richtung</th>
                  <th className="text-left p-3">Von → An</th>
                  <th className="text-left p-3">Status</th>
                  <th className="text-left p-3">Start</th>
                  <th className="text-left p-3">Ende</th>
                  <th className="text-left p-3">Dauer</th>
                  <th className="text-left p-3">Hangup</th>
                  <th className="text-left p-3"></th>
                </tr>
              </thead>
              <tbody>
                {calls?.map((c: any) => (
                  <tr
                    key={c.id}
                    className="border-t align-top hover:bg-muted/30 cursor-pointer"
                    onClick={() => setSelectedCallId(c.id)}
                  >
                    <td className="p-3">{c.provider}</td>
                    <td className="p-3 font-mono text-xs">{c.provider_call_id ?? "—"}</td>
                    <td className="p-3">{c.direction}</td>
                    <td className="p-3 text-xs">
                      {c.from_number ?? "—"} → {c.to_number ?? "—"}
                    </td>
                    <td className="p-3">
                      <Badge variant={c.status === "ended" ? "secondary" : c.status === "failed" ? "destructive" : "outline"}>
                        {c.status}
                      </Badge>
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">{fmt(c.answered_at ?? c.ringing_at ?? c.created_at)}</td>
                    <td className="p-3 text-xs text-muted-foreground">{fmt(c.ended_at)}</td>
                    <td className="p-3">{dur(c.duration_seconds)}</td>
                    <td className="p-3 text-xs">
                      {c.hangup_cause ?? "—"}
                      {c.hangup_by ? <span className="text-muted-foreground"> ({c.hangup_by})</span> : null}
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => { e.stopPropagation(); setSelectedCallId(c.id); }}
                      >
                        Debug
                      </Button>
                    </td>
                  </tr>
                ))}
                {!calls?.length && (
                  <tr><td colSpan={10} className="p-6 text-center text-muted-foreground text-sm">Noch keine Anrufe.</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>

        <TabsContent value="webhooks">
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left p-3">Empfangen</th>
                  <th className="text-left p-3">Provider</th>
                  <th className="text-left p-3">Event</th>
                  <th className="text-left p-3">Call-ID</th>
                  <th className="text-left p-3">Sig.</th>
                  <th className="text-left p-3">HTTP</th>
                  <th className="text-left p-3">Quelle</th>
                  <th className="text-left p-3">Fehler</th>
                </tr>
              </thead>
              <tbody>
                {events?.map((e: any) => (
                  <tr key={e.id} className="border-t align-top">
                    <td className="p-3 text-xs text-muted-foreground">{fmt(e.received_at)}</td>
                    <td className="p-3">{e.provider}</td>
                    <td className="p-3 text-xs">
                      {e.event_type ?? "—"}
                      {e.event_id ? <div className="font-mono text-[11px] text-muted-foreground">{e.event_id}</div> : null}
                    </td>
                    <td className="p-3 font-mono text-xs">{e.provider_call_id ?? "—"}</td>
                    <td className="p-3">
                      <Badge variant={e.signature_valid ? "secondary" : "destructive"}>
                        {e.signature_method ?? "—"} {e.signature_valid ? "✓" : "✗"}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <Badge variant={e.http_status < 300 ? "secondary" : "destructive"}>{e.http_status}</Badge>
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">{e.source_ip ?? "—"}</td>
                    <td className="p-3 text-xs text-destructive">{e.error_message ?? ""}</td>
                  </tr>
                ))}
                {!events?.length && (
                  <tr><td colSpan={8} className="p-6 text-center text-muted-foreground text-sm">Noch keine Webhook-Events.</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>
      </Tabs>

      <CallDebugSheet
        call={selectedCall}
        open={!!selectedCall}
        onOpenChange={(o) => !o && setSelectedCallId(null)}
      />
    </div>
  );
}

function CallDebugSheet({
  call,
  open,
  onOpenChange,
}: {
  call: any | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const providerCallId = call?.provider_call_id ?? null;
  const orgId = call?.organization_id ?? null;
  const fetchTimeline = useServerFn(getCallTimeline);

  const { data: timeline, isLoading: timelineLoading } = useQuery({
    queryKey: ["telephony_call_timeline", call?.id],
    enabled: !!call?.id,
    queryFn: () => fetchTimeline({ data: { telephony_call_id: call.id } }),
  });

  const lifecycleEvents = timeline?.events ?? [];
  const relatedEvents = timeline?.webhooks ?? [];
  const isLoading = timelineLoading;
  const callState = (timeline?.call as any)?.state ?? (call as any)?.state ?? null;
  const stateReason = (timeline?.call as any)?.state_reason ?? (call as any)?.state_reason ?? null;

  if (!call) return null;

  const startedAt = call.answered_at ?? call.ringing_at ?? call.created_at;
  const endedAt = call.ended_at;
  const requestId =
    call.raw_payload?.request_id ??
    call.raw_payload?.requestId ??
    call.raw_payload?.x_request_id ??
    null;
  const providerRequest = call.raw_payload?._request ?? null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="font-mono text-sm break-all">
            Call {call.id}
          </SheetTitle>
          <SheetDescription>
            Technische Debug-Ansicht für „{call.status}" — nutze diese Daten, um die Ursache von „nicht erreicht" oder Fehlversuchen nachzuverfolgen.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 mt-4 text-sm">
          <section className="space-y-2">
            <h3 className="text-xs font-medium uppercase text-muted-foreground">Outreach-Status</h3>
            <CallStateChain state={callState} reason={stateReason} />
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-medium uppercase text-muted-foreground">
              Lifecycle-Timeline {lifecycleEvents.length ? `(${lifecycleEvents.length})` : ""}
            </h3>
            {isLoading ? (
              <p className="text-xs text-muted-foreground">Lade…</p>
            ) : (
              <CallLifecycleTimeline events={lifecycleEvents as any} />
            )}
          </section>

          <section className="space-y-1">
            <h3 className="text-xs font-medium uppercase text-muted-foreground">Eckdaten</h3>
            <DebugRow label="Provider" value={call.provider} />
            <DebugRow label="Ausgelöster Endpoint" value={providerRequest?.url ? `${providerRequest.method ?? "POST"} ${providerRequest.url}` : "—"} mono />
            <DebugRow label="Request-Payload" value={providerRequest?.body ? JSON.stringify(providerRequest.body) : "—"} mono />
            <DebugRow label="Provider-Call-ID" value={providerCallId ?? "—"} mono />
            <DebugRow label="Request-ID" value={requestId ?? "—"} mono />
            <DebugRow label="Richtung" value={call.direction} />
            <DebugRow label="Status" value={call.status} />
            <DebugRow label="Hangup" value={`${call.hangup_cause ?? "—"}${call.hangup_by ? ` (${call.hangup_by})` : ""}`} />
            <DebugRow label="Von → An" value={`${call.from_number ?? "—"} → ${call.to_number ?? "—"}`} />
          </section>

          <section className="space-y-1">
            <h3 className="text-xs font-medium uppercase text-muted-foreground">Zeitraum</h3>
            <DebugRow label="Erstellt" value={fmt(call.created_at)} />
            <DebugRow label="Ringing" value={fmt(call.ringing_at)} />
            <DebugRow label="Answered" value={fmt(call.answered_at)} />
            <DebugRow label="Ended" value={fmt(endedAt)} />
            <DebugRow label="Dauer" value={dur(call.duration_seconds)} />
            <DebugRow
              label="Beobachtungsfenster"
              value={`${fmt(startedAt)} — ${fmt(endedAt ?? null)}`}
            />
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-medium uppercase text-muted-foreground">
              Webhook-Ereignisse {relatedEvents?.length ? `(${relatedEvents.length})` : ""}
            </h3>
            {isLoading && <p className="text-xs text-muted-foreground">Lade…</p>}
            {!isLoading && (!relatedEvents || relatedEvents.length === 0) && (
              <p className="text-xs text-muted-foreground">
                Keine Webhook-Events gefunden. Bei „nicht erreicht" ohne Events: Provider hat den Webhook
                nicht zugestellt — bitte URL & Signatur in der Provider-Konfiguration prüfen.
              </p>
            )}
            <ol className="space-y-2">
              {relatedEvents?.map((e: any, i: number) => (
                <li key={e.id} className="rounded border p-2 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline">#{i + 1}</Badge>
                    <span className="font-medium">{e.event_type ?? "event"}</span>
                    <span className="text-muted-foreground">{fmt(e.received_at)}</span>
                    <Badge variant={e.signature_valid ? "secondary" : "destructive"}>
                      {e.signature_method ?? "—"} {e.signature_valid ? "✓" : "✗"}
                    </Badge>
                    <Badge variant={e.http_status < 300 ? "secondary" : "destructive"}>HTTP {e.http_status}</Badge>
                  </div>
                  {e.error_message && (
                    <div className="mt-1 text-destructive">{e.error_message}</div>
                  )}
                  {(e.event_id || e.source_ip) && (
                    <div className="mt-1 text-muted-foreground font-mono">
                      {e.event_id ? <>event_id: {e.event_id}</> : null}
                      {e.event_id && e.source_ip ? " · " : ""}
                      {e.source_ip ? <>ip: {e.source_ip}</> : null}
                    </div>
                  )}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-muted-foreground">Payload anzeigen</summary>
                    <pre className="mt-1 max-h-64 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px]">
{JSON.stringify(e.payload, null, 2)}
                    </pre>
                  </details>
                </li>
              ))}
            </ol>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-medium uppercase text-muted-foreground">Provider-Antwort (Initiierung)</h3>
            <pre className="max-h-72 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px]">
{JSON.stringify(call.raw_payload, null, 2)}
            </pre>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DebugRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex gap-3 text-xs">
      <div className="w-40 shrink-0 text-muted-foreground">{label}</div>
      <div className={mono ? "font-mono break-all" : "break-all"}>{value}</div>
    </div>
  );
}
