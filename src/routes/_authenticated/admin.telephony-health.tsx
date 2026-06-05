import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { getTelephonyHealthcheck } from "@/lib/telephony-health.functions";
import { testTelephonyConnection } from "@/lib/telephony-api.functions";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCcw,
  Webhook,
  Phone,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/telephony-health")({
  component: TelephonyHealthPage,
});

function StatusBadge({ ok, label, neutral }: { ok: boolean | null; label: string; neutral?: boolean }) {
  if (ok === null) return <Badge variant="outline">{label}</Badge>;
  if (neutral) return <Badge variant="secondary" className="gap-1">{label}</Badge>;
  return (
    <Badge variant={ok ? "default" : "destructive"} className="gap-1">
      {ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
      {label}
    </Badge>
  );
}

function fmt(ts: string | null | undefined) {
  if (!ts) return "—";
  try { return new Date(ts).toLocaleString("de-DE"); } catch { return ts; }
}

function TelephonyHealthPage() {
  const { hasPermission } = useAuth();
  const fn = useServerFn(getTelephonyHealthcheck);
  const testFn = useServerFn(testTelephonyConnection);
  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["telephony-healthcheck"],
    queryFn: () => fn({ data: {} as never }),
    refetchOnWindowFocus: false,
  });

  if (!hasPermission("manage_system_settings")) {
    return <div className="p-6 text-sm text-muted-foreground">Keine Berechtigung.</div>;
  }
  if (isLoading || !data) return <div className="p-6">Lade Telefonie-Status …</div>;

  const lastEventAgeH = data.webhook_last_event_at
    ? (Date.now() - new Date(data.webhook_last_event_at).getTime()) / 3_600_000
    : null;
  const webhookStale = lastEventAgeH !== null && lastEventAgeH > 24;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-serif text-2xl flex items-center gap-2">
            <Activity className="h-6 w-6" /> Telefonie-Healthcheck
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Aggregierter Status der Telefonie-Integration: Provider, Webhook-Erreichbarkeit,
            Event-Aufkommen und Codec-/ALG-Checkliste für die Netzwerk-Verifikation
            (insb. Placetel-SIP-Themen).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isRefetching}
          >
            <RefreshCcw className={`h-4 w-4 mr-1 ${isRefetching ? "animate-spin" : ""}`} />
            Aktualisieren
          </Button>
          <Button
            size="sm"
            onClick={async () => {
              try {
                const r: any = await testFn();
                if (r?.ok) toast.success("Verbindung OK — " + (r.message ?? ""));
                else toast.error("Verbindung fehlgeschlagen: " + (r?.message ?? ""));
                refetch();
              } catch (e: any) {
                toast.error(e?.message ?? "Test fehlgeschlagen");
              }
            }}
          >
            Verbindung jetzt testen
          </Button>
        </div>
      </div>

      {!data.configured && (
        <Card className="p-5 border-amber-500/50 bg-amber-500/10">
          <div className="flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Keine Telefonie-Integration konfiguriert. Bitte erst unter <strong>Telefonie · Konfiguration</strong> einrichten.
          </div>
        </Card>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-primary" />
            <h3 className="font-semibold">Provider</h3>
          </div>
          <div className="text-sm space-y-1">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Anbieter</span>
              <span className="font-medium">{data.provider ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Status</span>
              <StatusBadge ok={data.is_active} label={data.is_active ? "Aktiv" : "Inaktiv"} />
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">API-Basis</span>
              <span className="font-mono text-xs break-all text-right">{data.api_base_url ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Standard-Caller-ID</span>
              <span className="font-mono text-xs">{data.default_caller_id ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Modus</span>
              <span>{data.provider_mode ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Zentrale Nummer</span>
              <span>{data.central_from_enabled ? data.central_from_number : "—"}</span>
            </div>
          </div>
          <hr />
          <div className="text-sm space-y-1">
            <div className="text-muted-foreground text-xs uppercase tracking-wider">Letzter Verbindungs-Test</div>
            <div className="flex items-center gap-2">
              <StatusBadge ok={data.last_test_ok} label={data.last_test_ok ? "OK" : data.last_test_ok === false ? "Fehler" : "Nie"} />
              <span className="text-xs text-muted-foreground">{fmt(data.last_test_at)}</span>
            </div>
            {data.last_test_message && (
              <p className="text-xs text-muted-foreground">{data.last_test_message}</p>
            )}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Webhook className="h-4 w-4 text-primary" />
            <h3 className="font-semibold">Webhook</h3>
          </div>
          <div className="text-sm space-y-1">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Endpoint erreichbar</span>
              <StatusBadge
                ok={data.webhook_reachable}
                label={
                  data.webhook_reachable === null
                    ? "Unbekannt"
                    : data.webhook_reachable
                      ? `Live (HTTP ${data.webhook_probe_status ?? "?"})`
                      : `Nicht erreichbar${data.webhook_probe_status ? ` (${data.webhook_probe_status})` : ""}`
                }
              />
            </div>
            {data.webhook_probe_url && (
              <div className="text-xs text-muted-foreground break-all font-mono">{data.webhook_probe_url}</div>
            )}
            {data.webhook_probe_error && (
              <div className="text-xs text-destructive">{data.webhook_probe_error}</div>
            )}
            <div className="flex justify-between gap-3 pt-2">
              <span className="text-muted-foreground">Letztes Provider-Event</span>
              <span className="text-xs">{fmt(data.webhook_last_event_at)}</span>
            </div>
            {webhookStale && (
              <p className="text-xs text-amber-600">
                ⚠ Seit über 24 h kein Event vom Provider — bitte Webhook im Placetel/Provider-Backend prüfen.
              </p>
            )}
            {data.webhook_last_error && (
              <div className="text-xs text-destructive">Letzter Fehler: {data.webhook_last_error}</div>
            )}
          </div>
          <hr />
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-2xl font-semibold">{data.events_24h}</div>
              <div className="text-[10px] uppercase text-muted-foreground tracking-wider">Events 24 h</div>
            </div>
            <div>
              <div className="text-2xl font-semibold">{data.events_7d}</div>
              <div className="text-[10px] uppercase text-muted-foreground tracking-wider">Events 7 d</div>
            </div>
            <div>
              <div className={`text-2xl font-semibold ${data.errors_24h > 0 ? "text-destructive" : ""}`}>
                {data.errors_24h}
              </div>
              <div className="text-[10px] uppercase text-muted-foreground tracking-wider">Fehler 24 h</div>
            </div>
          </div>
        </Card>
      </div>

      <Card className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-primary" />
          <h3 className="font-semibold">Codec- / ALG- / Netzwerk-Checkliste</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Manuell auf Router/Firewall/Switch des Anrufers zu prüfen — typische Ursachen für
          „kein Klingeln", Einweg-Audio oder Aussetzer bei Placetel & Co.
        </p>
        <div className="space-y-2">
          {data.checklist.map((c: any) => (
            <div key={c.key} className="rounded-md border border-border p-3">
              <div className="font-medium text-sm">☐ {c.label}</div>
              <div className="text-xs text-muted-foreground mt-1">{c.detail}</div>
            </div>
          ))}
        </div>
      </Card>

      <p className="text-xs text-muted-foreground">
        Stand: {fmt(data.generated_at)}
      </p>
    </div>
  );
}
