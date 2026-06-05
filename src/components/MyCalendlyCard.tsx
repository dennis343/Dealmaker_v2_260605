// Persönliche Calendly-Verbindung pro User.
// Nutzt die Per-User-ServerFns aus src/lib/calendly.functions.ts.
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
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
  getMyCalendlyIntegration, saveMyCalendlyPAT, saveMyCalendlyOAuthClient,
  buildMyCalendlyAuthorizeUrl, createMyCalendlyWebhook, deleteMyCalendlyWebhook,
  disconnectMyCalendly, testMyCalendly,
} from "@/lib/calendly.functions";

export function MyCalendlyCard() {
  const qc = useQueryClient();

  const fetchIntegration = useServerFn(getMyCalendlyIntegration);
  const savePAT = useServerFn(saveMyCalendlyPAT);
  const saveOAuth = useServerFn(saveMyCalendlyOAuthClient);
  const buildAuth = useServerFn(buildMyCalendlyAuthorizeUrl);
  const createHook = useServerFn(createMyCalendlyWebhook);
  const deleteHook = useServerFn(deleteMyCalendlyWebhook);
  const disconnect = useServerFn(disconnectMyCalendly);
  const testConn = useServerFn(testMyCalendly);

  const { data: integ } = useQuery({
    queryKey: ["my_calendly_integration"],
    queryFn: () => fetchIntegration(),
  });

  const [pat, setPat] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");

  const refresh = () => qc.invalidateQueries({ queryKey: ["my_calendly_integration"] });
  const copy = (t: string) => { navigator.clipboard.writeText(t); toast.success("Kopiert"); };

  const mPat = useMutation({
    mutationFn: (token: string) => savePAT({ data: { token } }),
    onSuccess: (r: any) => { toast.success(`Verbunden als ${r?.email ?? "Calendly-User"}`); setPat(""); refresh(); },
    onError: (e: any) => toast.error("Verbindung fehlgeschlagen", { description: e.message }),
  });
  const mTest = useMutation({
    mutationFn: () => testConn({}),
    onSuccess: (r: any) => { toast.success(`Live-Test OK: ${r.email}`); refresh(); },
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
    mutationFn: () => createHook({}),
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

  const connected = !!(integ as any)?.is_connected;
  const hasWebhook = !!(integ as any)?.webhook_subscription_uri;
  const webhookUrl = (integ as any)?.webhook_url ?? "";
  const oauthRedirect = (integ as any)?.oauth_redirect_uri ?? "";

  return (
    <Card className={`p-5 space-y-4 border-2 ${connected ? "border-green-500/40 bg-green-500/5" : ""}`}>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-medium">Meine Calendly-Verbindung</h3>
          <p className="text-xs text-muted-foreground">Persönlich pro User. Eingehende Termine werden dir als Setter zugeordnet.</p>
        </div>
        <Badge variant={connected ? "default" : "secondary"} className={connected ? "bg-green-600 hover:bg-green-600" : ""}>
          {connected ? <><CheckCircle2 className="h-3 w-3 mr-1" /> verbunden</> : "nicht verbunden"}
        </Badge>
      </div>

      {connected && (
        <div className="text-sm text-muted-foreground space-y-1">
          <div>Account: <code className="text-foreground">{(integ as any)?.calendly_user_email}</code></div>
          {(integ as any)?.calendly_scheduling_url && (
            <div>Scheduling URL: <a className="text-primary hover:underline" href={(integ as any).calendly_scheduling_url} target="_blank" rel="noreferrer">{(integ as any).calendly_scheduling_url}</a></div>
          )}
          <div>Auth: <Badge variant="outline">{(integ as any)?.auth_method?.toUpperCase()}</Badge></div>
        </div>
      )}

      {(integ as any)?.last_error && !(integ as any).last_error.startsWith("oauth_state:") && (
        <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Letzter Fehler</AlertTitle><AlertDescription>{(integ as any).last_error}</AlertDescription></Alert>
      )}

      {!connected && (
        <Tabs defaultValue="pat">
          <TabsList>
            <TabsTrigger value="pat">Personal Access Token</TabsTrigger>
            <TabsTrigger value="oauth">OAuth 2.0</TabsTrigger>
          </TabsList>

          <TabsContent value="pat" className="space-y-3 pt-4">
            <Alert>
              <AlertTitle>Schnellster Weg</AlertTitle>
              <AlertDescription>
                Erzeuge in Calendly unter <a className="text-primary hover:underline" href="https://calendly.com/integrations/api_webhooks" target="_blank" rel="noreferrer">Integrations → API & Webhooks <ExternalLink className="inline h-3 w-3" /></a> ein <strong>Personal Access Token</strong> mit <code>users:read</code>, <code>scheduled_events:read</code>, <code>webhooks:write</code>.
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
                <div>Bei <a className="text-primary hover:underline" href="https://developer.calendly.com/console/apps/new" target="_blank" rel="noreferrer">developer.calendly.com → Create App</a> Redirect URI eintragen:</div>
                <div className="flex gap-2">
                  <Input readOnly value={oauthRedirect} className="font-mono text-xs" />
                  <Button variant="outline" size="icon" onClick={() => copy(oauthRedirect)}><Copy className="h-4 w-4" /></Button>
                </div>
              </AlertDescription>
            </Alert>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Client ID</Label>
                <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder={(integ as any)?.oauth_client_id ?? ""} />
              </div>
              <div>
                <Label>Client Secret</Label>
                <Input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder={(integ as any)?.has_oauth_secret ? "•••••••• (gespeichert)" : ""} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => mOAuth.mutate({ client_id: clientId, client_secret: clientSecret })} disabled={!clientId || !clientSecret || mOAuth.isPending}>
                Speichern
              </Button>
              <Button onClick={() => mAuthorize.mutate()} disabled={!(integ as any)?.oauth_client_id || mAuthorize.isPending}>
                <Link2 className="h-4 w-4 mr-2" /> Mit Calendly autorisieren
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      )}

      <div className="space-y-2 pt-2 border-t">
        <Label className="text-xs">Webhook-URL</Label>
        <div className="flex gap-2">
          <Input readOnly value={webhookUrl} className="font-mono text-xs" />
          <Button variant="outline" size="icon" onClick={() => copy(webhookUrl)}><Copy className="h-4 w-4" /></Button>
        </div>
        <div className="flex items-center gap-2">
          {hasWebhook ? (
            <>
              <Badge variant="default"><CheckCircle2 className="h-3 w-3 mr-1" /> aktiv</Badge>
              <Button variant="outline" size="sm" onClick={() => mDeleteHook.mutate()} className="ml-auto">
                <Trash2 className="h-3 w-3 mr-1" /> Webhook entfernen
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => mCreateHook.mutate()} disabled={!connected || mCreateHook.isPending}>
              Webhook automatisch registrieren
            </Button>
          )}
        </div>
      </div>

      {connected && (
        <div className="flex gap-2 pt-2 border-t">
          <Button variant="outline" size="sm" onClick={() => mTest.mutate()} disabled={mTest.isPending}>
            <Plug className="h-3 w-3 mr-1" /> Verbindung testen
          </Button>
          <Button variant="outline" size="sm" onClick={() => mDisconnect.mutate()}>Trennen</Button>
        </div>
      )}
    </Card>
  );
}
