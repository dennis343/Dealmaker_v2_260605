import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getDeployStatus } from "@/lib/deploy-status.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Rocket, RefreshCw, ExternalLink, CheckCircle2, AlertTriangle,
  Activity, Webhook, Globe, Copy,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { de } from "date-fns/locale";

export const Route = createFileRoute("/_authenticated/admin/deploy")({ component: DeployPage });

function DeployPage() {
  const fn = useServerFn(getDeployStatus);
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["deploy-status"],
    queryFn: () => fn(),
    refetchInterval: 30_000,
  });

  if (isLoading || !data) {
    return <div className="text-sm text-muted-foreground">Lade Deploy-Status…</div>;
  }

  const publishUrl = `https://lovable.dev/projects/${data.lovable_project_id}`;
  const previewUrl = `https://id-preview--${data.lovable_project_id}.lovable.app`;
  const liveUrl = `https://project--${data.lovable_project_id}.lovable.app`;

  const fmt = (d?: string | null) =>
    d ? formatDistanceToNow(new Date(d), { addSuffix: true, locale: de }) : "—";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl">Deployment & Publish</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Übersicht über Frontend-, Backend-Status und Veröffentlichung.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
          Aktualisieren
        </Button>
      </div>

      {/* Publish Banner */}
      <Card className="p-6 bg-gradient-to-br from-primary/10 to-primary/5 border-primary/30">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-lg bg-primary/20">
            <Rocket className="h-6 w-6 text-primary" />
          </div>
          <div className="flex-1">
            <h3 className="font-serif text-lg mb-1">Frontend veröffentlichen</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Backend-Änderungen (Migrationen, Edge Functions, Webhooks, Cron-Jobs) werden{" "}
              <strong>automatisch</strong> bei jeder Änderung live geschaltet.
              Frontend-Änderungen erfordern einen manuellen Klick auf <strong>Publish</strong> im Lovable-Editor.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <a href={publishUrl} target="_blank" rel="noreferrer">
                  <Rocket className="h-4 w-4 mr-2" />
                  Im Lovable-Editor öffnen
                  <ExternalLink className="h-3 w-3 ml-2" />
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a href={liveUrl} target="_blank" rel="noreferrer">
                  <Globe className="h-4 w-4 mr-2" />
                  Live-URL prüfen
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a href={previewUrl} target="_blank" rel="noreferrer">
                  Preview-URL prüfen
                </a>
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* Version match */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Frontend-Version</span>
            <Badge variant="outline">Code</Badge>
          </div>
          <div className="font-serif text-3xl">v{data.frontend_version}</div>
          <p className="text-xs text-muted-foreground mt-2">
            Im Bundle. Geht erst nach Publish auf Live.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Backend-Version</span>
            <Badge variant="outline">Datenbank</Badge>
          </div>
          <div className="font-serif text-3xl">{data.backend_version ? `v${data.backend_version}` : "—"}</div>
          <p className="text-xs text-muted-foreground mt-2">
            Letzte Migration: {fmt(data.backend_released_at)}
          </p>
        </Card>
      </div>

      {data.version_match ? (
        <Alert className="border-emerald-500/40 bg-emerald-500/5">
          <CheckCircle2 className="h-4 w-4 !text-emerald-600" />
          <AlertTitle>Versionen synchronisiert</AlertTitle>
          <AlertDescription>
            Frontend (v{data.frontend_version}) und Backend (v{data.backend_version}) sind auf demselben Stand.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert className="border-amber-500/40 bg-amber-500/5">
          <AlertTriangle className="h-4 w-4 !text-amber-600" />
          <AlertTitle>Unveröffentlichte Frontend-Änderungen</AlertTitle>
          <AlertDescription>
            Backend ist auf v{data.backend_version}, Frontend-Bundle aber auf v{data.frontend_version}.
            Im Lovable-Editor auf <strong>Publish</strong> klicken, um Frontend live zu schalten.
          </AlertDescription>
        </Alert>
      )}

      {/* Health checks */}
      <div className="grid md:grid-cols-3 gap-4">
        <HealthCard
          icon={Webhook}
          title="Webhook-Dispatch"
          status={
            data.last_webhook_delivery
              ? data.last_webhook_delivery.status === "success" ? "ok" : "warn"
              : "idle"
          }
          primary={fmt(data.last_webhook_delivery?.created_at)}
          secondary={
            data.last_webhook_delivery
              ? `Status: ${data.last_webhook_delivery.status} · ${data.pending_deliveries} in Queue`
              : "Noch keine Lieferung"
          }
        />
        <HealthCard
          icon={Globe}
          title="Inbound API"
          status={data.last_api_request ? "ok" : "idle"}
          primary={fmt(data.last_api_request?.created_at)}
          secondary={
            data.last_api_request
              ? `${data.last_api_request.status_code ?? "—"} · ${data.last_api_request.method ?? ""} ${data.last_api_request.endpoint ?? ""}`
              : "Noch kein Request"
          }
        />
        <HealthCard
          icon={Activity}
          title="Module"
          status={data.modules_with_errors > 0 ? "warn" : "ok"}
          primary={`${data.modules.length} aktiv`}
          secondary={
            data.modules_with_errors > 0
              ? `${data.modules_with_errors} mit Fehler`
              : "Alle gesund"
          }
        />
      </div>

      {/* URLs */}
      <Card className="p-5">
        <h3 className="font-serif text-lg mb-4">Stabile URLs</h3>
        <div className="space-y-2">
          <UrlRow label="Live (Production)" url={liveUrl} />
          <UrlRow label="Preview (Latest Build)" url={previewUrl} />
          <UrlRow label="Custom Domain" url="https://pvb.eskalator.app" />
        </div>
      </Card>
    </div>
  );
}

function HealthCard({
  icon: Icon, title, status, primary, secondary,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  status: "ok" | "warn" | "error" | "idle";
  primary: string;
  secondary: string;
}) {
  const colors = {
    ok: "text-emerald-600 bg-emerald-500/10",
    warn: "text-amber-600 bg-amber-500/10",
    error: "text-red-600 bg-red-500/10",
    idle: "text-muted-foreground bg-muted",
  }[status];
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-3">
        <div className={`p-2 rounded-md ${colors}`}>
          <Icon className="h-4 w-4" />
        </div>
        <span className="text-xs uppercase tracking-wider text-muted-foreground">{title}</span>
      </div>
      <div className="font-medium">{primary}</div>
      <p className="text-xs text-muted-foreground mt-1">{secondary}</p>
    </Card>
  );
}

function UrlRow({ label, url }: { label: string; url: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b last:border-0">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        <a href={url} target="_blank" rel="noreferrer" className="text-sm font-mono truncate block hover:underline">
          {url}
        </a>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => { navigator.clipboard.writeText(url); toast.success("Kopiert"); }}
      >
        <Copy className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
