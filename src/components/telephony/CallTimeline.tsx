import { Badge } from "@/components/ui/badge";
import { CALL_STATE_LABEL, CALL_STATE_ORDER, CALL_STATE_DESCRIPTION, type CallState } from "@/lib/telephony-state-machine";
import { formatDateTimeCET } from "@/lib/format-date";

type LifecycleEvent = {
  id: string;
  event_type: string;
  state?: string | null;
  state_reason?: string | null;
  direction?: string | null;
  endpoint?: string | null;
  status_code?: number | null;
  message?: string | null;
  raw_payload?: any;
  occurred_at: string;
};

export function CallStateChain({ state, reason }: { state?: string | null; reason?: string | null }) {
  const current = (state ?? "initiated") as CallState;
  const isFailed = current === "failed";
  const order = CALL_STATE_ORDER;
  const idx = order.indexOf(current as any);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {order.map((s, i) => {
          const reached = !isFailed && i <= idx;
          const isCurrent = !isFailed && s === current;
          return (
            <div key={s} className="flex items-center gap-1.5">
              <Badge
                variant={isCurrent ? "default" : reached ? "secondary" : "outline"}
                className={isCurrent ? "ring-2 ring-primary/40" : ""}
                title={CALL_STATE_DESCRIPTION[s]}
              >
                {CALL_STATE_LABEL[s]}
              </Badge>
              {i < order.length - 1 && <span className="text-muted-foreground text-xs">›</span>}
            </div>
          );
        })}
        {isFailed && (
          <Badge variant="destructive" title={reason ?? CALL_STATE_DESCRIPTION.failed}>
            {CALL_STATE_LABEL.failed}
          </Badge>
        )}
      </div>
      {isFailed && reason && (
        <p className="text-xs text-destructive">{reason}</p>
      )}
    </div>
  );
}

export function CallLifecycleTimeline({ events }: { events: LifecycleEvent[] }) {
  if (!events?.length) {
    return (
      <p className="text-xs text-muted-foreground">
        Noch keine Lifecycle-Events. Sobald Placetel Webhooks sendet, erscheinen hier SIP-Annahme,
        Outbound-Aufbau und Verbindungsstatus mit Zeitstempel.
      </p>
    );
  }
  return (
    <ol className="space-y-2">
      {events.map((e) => {
        const dirColor =
          e.direction === "inbound_sip"
            ? "border-l-blue-500"
            : e.direction === "outbound_target"
            ? "border-l-emerald-500"
            : "border-l-muted-foreground/40";
        return (
          <li key={e.id} className={`rounded border border-l-4 ${dirColor} p-2 text-xs`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{e.event_type}</span>
              {e.state && <Badge variant="outline">{CALL_STATE_LABEL[e.state as CallState] ?? e.state}</Badge>}
              {typeof e.status_code === "number" && (
                <Badge variant={e.status_code < 300 ? "secondary" : "destructive"}>HTTP {e.status_code}</Badge>
              )}
              {e.direction && <span className="text-muted-foreground">{e.direction}</span>}
              <span className="ml-auto text-muted-foreground">{formatDateTimeCET(e.occurred_at)}</span>
            </div>
            {e.endpoint && <div className="mt-1 font-mono text-[11px] text-muted-foreground">{e.endpoint}</div>}
            {e.message && <div className="mt-1">{e.message}</div>}
            {e.state_reason && <div className="mt-1 text-destructive">{e.state_reason}</div>}
            {e.raw_payload && (
              <details className="mt-1">
                <summary className="cursor-pointer text-muted-foreground">Payload</summary>
                <pre className="mt-1 max-h-56 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px]">{JSON.stringify(e.raw_payload, null, 2)}</pre>
              </details>
            )}
          </li>
        );
      })}
    </ol>
  );
}
