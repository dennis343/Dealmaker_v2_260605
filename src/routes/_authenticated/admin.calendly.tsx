import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import { Copy, ExternalLink, CheckCircle2, AlertTriangle, Link2, Trash2, Plug } from "lucide-react";
import {
  getCalendlyIntegration, savePersonalAccessToken, saveOAuthClient,
  buildOAuthAuthorizeUrl, createCalendlyWebhook, deleteCalendlyWebhook, disconnectCalendly,
  testCalendlyConnection,
} from "@/lib/calendly.functions";

export const Route = createFileRoute("/_authenticated/admin/calendly")({ component: CalendlyAdmin });

function CalendlyAdmin() {
  const qc = useQueryClient();
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const fetchIntegration = useServerFn(getCalendlyIntegration);
  const savePAT = useServerFn(savePersonalAccessToken);
  const saveOAuth = useServerFn(saveOAuthClient);
  const buildAuth = useServerFn(buildOAuthAuthorizeUrl);
  const createHook = useServerFn(createCalendlyWebhook);
  const deleteHook = useServerFn(deleteCalendlyWebhook);
  const disconnect = useServerFn(disconnectCalendly);
  const testConn = useServerFn(testCalendlyConnection);

  const { data: integ } = useQuery({ queryKey: ["calendly_integration"], queryFn: () => fetchIntegration() });
  const { data: status } = useQuery({
    queryKey: ["module_status_calendly"],
    queryFn: async () => {
      const { data } = await supabase.from("module_status").select("*").eq("module_key", "calendly").maybeSingle();
      return data;
    },
    refetchInterval: 10000,
  });
  const { data: events } = useQuery({
    queryKey: ["calendly_recent"],
    queryFn: async () => {
      const { data } = await supabase.from("calendly_events")
        .select("event_name, invitee_email, status, start_time, matched_status, created_at")
        .order("created_at", { ascending: false }).limit(15);
      return data ?? [];
    },
    refetchInterval: 10000,
  });

  const [pat, setPat] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");

  const copy = (text: string) => { navigator.clipboard.writeText(text); toast.success("In Zwischenablage kopiert"); };
  const refresh = () => qc.invalidateQueries({ queryKey: ["calendly_integration"] });

  const mPat = useMutation({
    mutationFn: (token: string) => savePAT({ data: { token } }),
    onSuccess: (r: any) => {
      toast.success(`✓ Verbunden als ${r.email ?? "Calendly-User"}`, {
        description: r.scheduling_url ?? "Verbindung erfolgreich gespeichert.",
        duration: 6000,
      });
      setPat("");
      refresh();
    },
    onError: (e: any) => toast.error("Verbindung fehlgeschlagen", { description: e.message }),
  });
  const mTest = useMutation({
    mutationFn: () => testConn({}),
    onSuccess: (r: any) => { toast.success(`Live-Test erfolgreich: ${r.email}`); refresh(); },
    onError: (e: any) => toast.error("Live-Test fehlgeschlagen", { description: e.message }),
  });
  const mOAuth = useMutation({
    mutationFn: (d: { client_id: string; client_secret: string }) => saveOAuth({ data: d }),
    onSuccess: () => { toast.success("OAuth-Client gespeichert"); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const mAuthorize = useMutation({
    mutationFn: () => buildAuth({}),
    onSuccess: (r: any) => { window.location.href = r.url; },
    onError: (e: any) => toast.error(e.message),
  });
  const mCreateHook = useMutation({
    mutationFn: () => createHook({ data: { callback_url: webhookUrl, scope: "user" } }),
    onSuccess: () => { toast.success("Webhook bei Calendly registriert"); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const mDeleteHook = useMutation({
    mutationFn: () => deleteHook({}),
    onSuccess: () => { toast.success("Webhook entfernt"); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });
  const mDisconnect = useMutation({
    mutationFn: () => disconnect({}),
    onSuccess: () => { toast.success("Calendly getrennt"); refresh(); },
    onError: (e: any) => toast.error(e.message),
  });

  const connected = !!integ?.is_connected;
  const hasWebhook = !!integ?.webhook_subscription_uri;
  const webhookUrl = integ?.webhook_url ?? `${origin}/api/public/calendly-webhook`;
  const oauthRedirect = integ?.oauth_redirect_uri ?? `${origin}/api/calendly/oauth/callback`;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-serif text-2xl">Calendly Integration</h2>
        <p className="text-sm text-muted-foreground">Verbinde Calendly via Personal Access Token oder OAuth-App und registriere den Webhook automatisch.</p>
      </div>

      {/* Status */}
      <Card className={`p-5 space-y-3 border-2 ${connected ? "border-green-500/40 bg-green-500/5" : "border-muted"}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {connected ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <AlertTriangle className="h-5 w-5 text-muted-foreground" />}
            <h3 className="font-medium">Verbindung</h3>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={connected ? "default" : "secondary"} className={connected ? "bg-green-600 hover:bg-green-600" : ""}>
              {connected ? <><CheckCircle2 className="h-3 w-3 mr-1" /> aktiv verbunden</> : "nicht verbunden"}
            </Badge>
            <Badge variant={status?.status === "healthy" ? "default" : (status?.status === "critical" || status?.status === "warning") ? "destructive" : "secondary"}>
              Modul: {status?.status ?? "unknown"}
            </Badge>
          </div>
        </div>
        {connected && (
          <>
            <Alert className="border-green-500/40 bg-green-500/10">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <AlertTitle className="text-green-700 dark:text-green-400">Calendly ist verbunden</AlertTitle>
              <AlertDescription>Eingehende Termine werden automatisch importiert und Leads zugeordnet.</AlertDescription>
            </Alert>
            <div className="text-sm text-muted-foreground space-y-1">
              <div>Account: <code className="text-foreground">{integ?.calendly_user_email}</code></div>
              {integ?.calendly_scheduling_url && (
                <div>Scheduling URL: <a className="text-primary hover:underline" href={integ.calendly_scheduling_url} target="_blank" rel="noreferrer">{integ.calendly_scheduling_url}</a></div>
              )}
              <div>Auth-Methode: <Badge variant="outline">{integ?.auth_method?.toUpperCase()}</Badge></div>
              {integ?.last_connected_at && (
                <div>Zuletzt verifiziert: {new Date(integ.last_connected_at).toLocaleString("de-DE")}</div>
              )}
            </div>
          </>
        )}
        {integ?.last_error && !integ.last_error.startsWith("oauth_state:") && (
          <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Letzter Fehler</AlertTitle><AlertDescription>{integ.last_error}</AlertDescription></Alert>
        )}
        <div className="flex gap-2">
          {integ && (
            <Button variant="outline" size="sm" onClick={() => mTest.mutate()} disabled={mTest.isPending}>
              <Plug className="h-3 w-3 mr-1" /> {mTest.isPending ? "Teste…" : "Verbindung jetzt testen"}
            </Button>
          )}
          {connected && (
            <Button variant="outline" size="sm" onClick={() => mDisconnect.mutate()}>Trennen</Button>
          )}
        </div>
      </Card>

      {/* Auth Setup */}
      <Card className="p-5 space-y-4">
        <h3 className="font-medium">Schritt 1 — Auth-Methode wählen</h3>
        <Tabs defaultValue={integ?.auth_method ?? "pat"}>
          <TabsList>
            <TabsTrigger value="pat">Personal Access Token</TabsTrigger>
            <TabsTrigger value="oauth">OAuth 2.0 App</TabsTrigger>
          </TabsList>

          <TabsContent value="pat" className="space-y-3 pt-4">
            <Alert>
              <AlertTitle>Einfachste Variante</AlertTitle>
              <AlertDescription>
                Lege in Calendly unter <a className="text-primary hover:underline" href="https://calendly.com/integrations/api_webhooks" target="_blank" rel="noreferrer">Integrations → API & Webhooks <ExternalLink className="inline h-3 w-3" /></a> ein <strong>Personal Access Token</strong> mit <code>users:read</code>, <code>scheduled_events:read</code> und <code>webhooks:write</code> an und füge es hier ein.
              </AlertDescription>
            </Alert>
            <Label>Personal Access Token</Label>
            <Input type="password" value={pat} onChange={(e) => setPat(e.target.value)} placeholder="eyJraWQi…" />
            <Button onClick={() => mPat.mutate(pat)} disabled={!pat || mPat.isPending}>
              <Plug className="h-4 w-4 mr-2" /> Token speichern & verbinden
            </Button>
          </TabsContent>

          <TabsContent value="oauth" className="space-y-3 pt-4">
            <Alert>
              <AlertTitle>OAuth-App erstellen</AlertTitle>
              <AlertDescription className="space-y-2">
                <div>Lege unter <a className="text-primary hover:underline" href="https://developer.calendly.com/console/apps/new" target="_blank" rel="noreferrer">developer.calendly.com → Create App <ExternalLink className="inline h-3 w-3" /></a> eine neue OAuth-App an. Nutze folgende <strong>Redirect URI</strong>:</div>
                <div className="flex gap-2">
                  <Input readOnly value={oauthRedirect} className="font-mono text-xs" />
                  <Button variant="outline" size="icon" onClick={() => copy(oauthRedirect)}><Copy className="h-4 w-4" /></Button>
                </div>
                <div className="text-xs">Kind of app: <strong>Web</strong> · Environment: <strong>Production</strong> · benötigte Scopes: <code>users:read</code>, <code>scheduled_events:read</code>, <code>webhooks:write</code>.</div>
              </AlertDescription>
            </Alert>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Client ID</Label>
                <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder={integ?.oauth_client_id ?? ""} />
              </div>
              <div>
                <Label>Client Secret</Label>
                <Input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder={integ?.has_oauth_secret ? "•••••••• (gespeichert)" : ""} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => mOAuth.mutate({ client_id: clientId, client_secret: clientSecret })} disabled={!clientId || !clientSecret || mOAuth.isPending}>
                Speichern
              </Button>
              <Button onClick={() => mAuthorize.mutate()} disabled={!integ?.oauth_client_id || mAuthorize.isPending}>
                <Link2 className="h-4 w-4 mr-2" /> Mit Calendly autorisieren
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </Card>

      {/* Webhook */}
      <Card className="p-5 space-y-3">
        <h3 className="font-medium">Schritt 2 — Webhook</h3>
        <p className="text-sm text-muted-foreground">Webhook-URL (wird an Calendly gemeldet):</p>
        <div className="flex gap-2">
          <Input readOnly value={webhookUrl} className="font-mono text-xs" />
          <Button variant="outline" size="icon" onClick={() => copy(webhookUrl)}><Copy className="h-4 w-4" /></Button>
        </div>
        <div className="flex items-center gap-2 pt-2">
          {hasWebhook ? (
            <>
              <Badge variant="default"><CheckCircle2 className="h-3 w-3 mr-1" /> aktiv</Badge>
              <span className="text-xs text-muted-foreground font-mono truncate">{integ?.webhook_subscription_uri}</span>
              <Button variant="outline" size="sm" onClick={() => mDeleteHook.mutate()} className="ml-auto">
                <Trash2 className="h-3 w-3 mr-1" /> Entfernen
              </Button>
            </>
          ) : (
            <Button onClick={() => mCreateHook.mutate()} disabled={!connected || mCreateHook.isPending}>
              Webhook automatisch registrieren
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Ereignisse: <code>invitee.created</code>, <code>invitee.canceled</code>. Benötigte Calendly-Scopes: <code>scheduled_events:read</code> und <code>webhooks:write</code>. Signatur wird per HMAC-SHA256 validiert.</p>
      </Card>

      {/* Recent events */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b"><h3 className="font-medium">Letzte 15 Events</h3></div>
        {!events?.length ? (
          <div className="p-6 text-sm text-muted-foreground">Noch keine Calendly-Events empfangen.</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase">
              <tr><th className="text-left px-3 py-2">Empfangen</th><th className="text-left px-3 py-2">Event</th><th className="text-left px-3 py-2">Invitee</th><th className="text-left px-3 py-2">Termin</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Match</th></tr>
            </thead>
            <tbody>
              {events.map((e: any, i: number) => (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2 text-muted-foreground">{new Date(e.created_at).toLocaleString("de-DE")}</td>
                  <td className="px-3 py-2">{e.event_name}</td>
                  <td className="px-3 py-2">{e.invitee_email}</td>
                  <td className="px-3 py-2">{e.start_time ? new Date(e.start_time).toLocaleString("de-DE") : "—"}</td>
                  <td className="px-3 py-2 text-center"><Badge variant={e.status === "canceled" ? "destructive" : "default"}>{e.status}</Badge></td>
                  <td className="px-3 py-2 text-center"><Badge variant="secondary">{e.matched_status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
