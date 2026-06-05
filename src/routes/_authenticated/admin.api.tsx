import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  listApiClients, createApiClient, revokeApiClient,
  listWebhookEndpoints, createWebhookEndpoint, toggleWebhookEndpoint, deleteWebhookEndpoint,
  sendTestWebhook, listRecentDeliveries, listRecentApiRequests,
  recordApiKeyAccess, listApiKeyAuditLog,
} from "@/lib/api-admin.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Plus, Copy, Trash2, Send, CheckCircle2, XCircle, RefreshCw, Download, ShieldAlert, Eye, FileText } from "lucide-react";
import { useEffect } from "react";

export const Route = createFileRoute("/_authenticated/admin/api")({ component: ApiAdmin });

const ALL_EVENTS = ["lead.created", "lead.stage_changed", "test.ping"];
const ALL_SCOPES = ["leads:write", "leads:read", "*"];

function ApiAdmin() {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-serif text-2xl">API & Webhooks</h2>
        <p className="text-sm text-muted-foreground mt-1">Inbound API-Schlüssel, Outbound-Endpunkte und Lieferprotokolle.</p>
      </div>
      <ApiClientsSection />
      <ApiKeyAuditSection />
      <WebhooksSection />
      <DeliveriesSection />
      <InboundLogSection />
    </div>
  );
}

import { copyToClipboard } from "@/lib/clipboard";
function copy(text: string) {
  if (copyToClipboard(text)) toast.success("Kopiert");
  else toast.error("Konnte nicht kopieren");
}

function ApiClientsSection() {
  const qc = useQueryClient();
  const list = useServerFn(listApiClients);
  const create = useServerFn(createApiClient);
  const revoke = useServerFn(revokeApiClient);
  const recordAccess = useServerFn(recordApiKeyAccess);
  const { data, isLoading } = useQuery({ queryKey: ["api_clients"], queryFn: () => list() });
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ id: string; api_key: string; prefix: string } | null>(null);
  const [name, setName] = useState(""); const [desc, setDesc] = useState(""); const [scopes, setScopes] = useState<string[]>(["leads:write"]);
  const [confirmRevoke, setConfirmRevoke] = useState<{ id: string; name: string; prefix: string } | null>(null);
  const [revokeStatus, setRevokeStatus] = useState<{ id: string; state: "pending" | "revoked" | "already_revoked" | "error"; message?: string } | null>(null);

  // Log "viewed" once per newly-created key reveal
  useEffect(() => {
    if (created?.id) {
      recordAccess({ data: { api_client_id: created.id, event: "viewed", prefix: created.prefix } })
        .catch((e: unknown) => console.error("[audit:viewed] failed", e));
    }
  }, [created?.id, created?.prefix, recordAccess]);

  const m = useMutation({
    mutationFn: () => create({ data: { name, description: desc, scopes } }),
    onSuccess: (r: any) => {
      if (!r || typeof r.api_key !== "string" || r.api_key.length < 20) {
        console.error("[createApiClient] unerwartete Antwort", r);
        toast.error("Schlüssel konnte nicht erzeugt werden");
        return;
      }
      setCreated({ id: r.id, api_key: r.api_key, prefix: r.prefix });
      qc.invalidateQueries({ queryKey: ["api_clients"] });
      qc.invalidateQueries({ queryKey: ["api_key_audit"] });
      setName(""); setDesc("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  const rev = useMutation({
    mutationFn: (id: string) => revoke({ data: { id } }),
    onMutate: (id: string) => { setRevokeStatus({ id, state: "pending" }); },
    onSuccess: (r: any, id) => {
      const state = r?.status === "already_revoked" ? "already_revoked" : "revoked";
      setRevokeStatus({ id, state });
      if (state === "revoked") toast.success(`Widerrufen: ${r?.name ?? ""} (${r?.prefix ?? ""}…)`);
      else toast.info("Schlüssel war bereits widerrufen.");
      qc.invalidateQueries({ queryKey: ["api_clients"] });
      qc.invalidateQueries({ queryKey: ["api_key_audit"] });
    },
    onError: (e: any, id) => {
      setRevokeStatus({ id, state: "error", message: e?.message ?? "Fehler" });
      toast.error(`Widerruf fehlgeschlagen: ${e?.message ?? "Unbekannt"}`);
    },
  });

  const handleCopy = (id: string, prefix: string, value: string) => {
    if (copyToClipboard(value)) {
      toast.success("Kopiert");
      recordAccess({ data: { api_client_id: id, event: "copied", prefix } }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["api_key_audit"] });
    } else toast.error("Konnte nicht kopieren");
  };

  const handleDownload = (id: string, prefix: string, value: string) => {
    try {
      const blob = new Blob([
        `# Anwalt API Key\nprefix: ${prefix}\ncreated_at: ${new Date().toISOString()}\nkey: ${value}\n`,
      ], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `anwalt-api-key-${prefix}.txt`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      recordAccess({ data: { api_client_id: id, event: "downloaded", prefix } }).catch(() => {});
      qc.invalidateQueries({ queryKey: ["api_key_audit"] });
      toast.success("Heruntergeladen — sicher aufbewahren!");
    } catch (e: any) {
      toast.error("Download fehlgeschlagen");
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Inbound API-Schlüssel</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setCreated(null); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="h-4 w-4 mr-1" /> Neuer Schlüssel</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>API-Schlüssel anlegen</DialogTitle></DialogHeader>
            {!created ? (
              <div className="space-y-3">
                <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="z.B. Anlassdienst Inbound" /></div>
                <div><Label>Beschreibung</Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
                <div>
                  <Label>Scopes</Label>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {ALL_SCOPES.map((s) => (
                      <Badge key={s} variant={scopes.includes(s) ? "default" : "outline"} className="cursor-pointer"
                        onClick={() => setScopes(scopes.includes(s) ? scopes.filter((x) => x !== s) : [...scopes, s])}>{s}</Badge>
                    ))}
                  </div>
                </div>
                <DialogFooter><Button onClick={() => m.mutate()} disabled={!name || scopes.length === 0 || m.isPending}>Erstellen</Button></DialogFooter>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Schlüssel wird <strong>nur einmal</strong> angezeigt. Sicher kopieren oder herunterladen.</p>
                <code
                  className="block w-full select-all break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-xs cursor-text"
                  onClick={(e) => {
                    const r = document.createRange();
                    r.selectNodeContents(e.currentTarget);
                    const sel = window.getSelection();
                    sel?.removeAllRanges(); sel?.addRange(r);
                  }}
                >{created.api_key}</code>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => handleDownload(created.id, created.prefix, created.api_key)}>
                    <Download className="h-4 w-4 mr-1" /> Herunterladen
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => handleCopy(created.id, created.prefix, created.api_key)}>
                    <Copy className="h-4 w-4 mr-1" /> Kopieren
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Anzeigen, Kopieren und Herunterladen werden im Audit-Log protokolliert.</p>
                <DialogFooter><Button onClick={() => setOpen(false)}>Fertig</Button></DialogFooter>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Lädt …</p> :
       !data?.length ? <p className="text-sm text-muted-foreground">Noch keine Schlüssel.</p> : (
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-muted-foreground"><tr>
            <th className="text-left py-2">Name</th><th className="text-left">Prefix</th><th className="text-left">Scopes</th>
            <th>Status</th><th>Letzte Nutzung</th><th></th>
          </tr></thead>
          <tbody>
            {(data as any[]).map((c) => {
              const rs = revokeStatus?.id === c.id ? revokeStatus : null;
              const pending = rs?.state === "pending";
              const isRevoked = !c.is_active || !!c.revoked_at;
              return (
                <tr key={c.id} className="border-t">
                  <td className="py-2">{c.name}</td>
                  <td className="font-mono text-xs">{c.api_key_prefix}…</td>
                  <td><div className="flex flex-wrap gap-1">{(c.scopes ?? []).map((s: string) => <Badge key={s} variant="secondary">{s}</Badge>)}</div></td>
                  <td className="text-center">
                    {pending ? <Badge variant="outline" className="gap-1"><RefreshCw className="h-3 w-3 animate-spin" />Widerrufe …</Badge>
                      : rs?.state === "error" ? <Badge variant="destructive" className="gap-1"><ShieldAlert className="h-3 w-3" />Fehler</Badge>
                      : isRevoked ? <Badge variant="destructive" className="gap-1"><XCircle className="h-3 w-3" />Widerrufen</Badge>
                      : <Badge className="gap-1 bg-emerald-100 text-emerald-800 hover:bg-emerald-100"><CheckCircle2 className="h-3 w-3" />Aktiv</Badge>}
                    {c.revoked_at && (
                      <div className="text-[10px] text-muted-foreground mt-1">am {new Date(c.revoked_at).toLocaleString("de-DE")}</div>
                    )}
                  </td>
                  <td className="text-center text-muted-foreground text-xs">{c.last_used_at ? new Date(c.last_used_at).toLocaleString("de-DE") : "—"}</td>
                  <td className="text-right">
                    {!isRevoked && (
                      <Button
                        variant="ghost" size="sm"
                        disabled={pending}
                        onClick={() => setConfirmRevoke({ id: c.id, name: c.name, prefix: c.api_key_prefix })}
                        aria-label={`Schlüssel ${c.name} widerrufen`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-xs text-muted-foreground">
        Endpoint: <code>POST {typeof window !== "undefined" ? window.location.origin : ""}/api/public/inbound-lead</code>{" · "}
        Header <code>Authorization: Bearer &lt;key&gt;</code>
      </p>

      <AlertDialog open={!!confirmRevoke} onOpenChange={(o) => { if (!o) setConfirmRevoke(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-destructive" />Schlüssel endgültig widerrufen?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmRevoke && (
                <>
                  Der Schlüssel <strong>{confirmRevoke.name}</strong> (<code className="font-mono">{confirmRevoke.prefix}…</code>) wird sofort deaktiviert.
                  Anwendungen, die diesen Schlüssel verwenden, werden anschließend abgelehnt. Diese Aktion lässt sich <strong>nicht rückgängig</strong> machen.
                  Der Vorgang wird mit Nutzer und Zeitstempel im Audit-Log protokolliert.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rev.isPending}>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={rev.isPending}
              onClick={() => {
                if (!confirmRevoke) return;
                const id = confirmRevoke.id;
                setConfirmRevoke(null);
                rev.mutate(id);
              }}
            >Endgültig widerrufen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function ApiKeyAuditSection() {
  const qc = useQueryClient();
  const list = useServerFn(listApiKeyAuditLog);
  const { data, isFetching } = useQuery({ queryKey: ["api_key_audit"], queryFn: () => list(), refetchInterval: 20000 });
  const labels: Record<string, string> = {
    created: "Angelegt", viewed: "Angezeigt", copied: "Kopiert", downloaded: "Heruntergeladen",
    revoked: "Widerrufen", revoke_failed: "Widerruf-Fehler", list_viewed: "Liste geöffnet",
  };
  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-muted-foreground" />
          <h3 className="font-medium">API-Schlüssel Audit-Log</h3>
        </div>
        <Button variant="ghost" size="sm" onClick={() => qc.invalidateQueries({ queryKey: ["api_key_audit"] })}>
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>
      {!data?.length ? <p className="text-sm text-muted-foreground">Noch keine Audit-Einträge.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground"><tr>
              <th className="text-left py-2">Zeit</th>
              <th className="text-left">Ereignis</th>
              <th className="text-left">Schlüssel</th>
              <th className="text-left">Benutzer</th>
              <th className="text-left">Detail</th>
            </tr></thead>
            <tbody>
              {(data as any[]).map((row) => {
                const isError = row.event === "revoke_failed";
                const isRevoke = row.event === "revoked";
                return (
                  <tr key={row.id} className="border-t align-top">
                    <td className="py-2 text-xs text-muted-foreground whitespace-nowrap">{new Date(row.created_at).toLocaleString("de-DE")}</td>
                    <td>
                      <Badge variant={isError ? "destructive" : isRevoke ? "outline" : "secondary"} className="gap-1">
                        {row.event === "viewed" && <Eye className="h-3 w-3" />}
                        {row.event === "copied" && <Copy className="h-3 w-3" />}
                        {row.event === "downloaded" && <Download className="h-3 w-3" />}
                        {row.event === "revoked" && <XCircle className="h-3 w-3" />}
                        {row.event === "revoke_failed" && <ShieldAlert className="h-3 w-3" />}
                        {row.event === "created" && <Plus className="h-3 w-3" />}
                        {labels[row.event] ?? row.event}
                      </Badge>
                    </td>
                    <td className="text-xs">
                      {row.api_clients?.name ?? row.metadata?.name ?? "—"}
                      {(row.api_clients?.api_key_prefix || row.metadata?.prefix) && (
                        <div className="font-mono text-[10px] text-muted-foreground">{row.api_clients?.api_key_prefix ?? row.metadata?.prefix}…</div>
                      )}
                    </td>
                    <td className="text-xs">{row.profiles?.full_name ?? row.profiles?.email ?? row.user_id?.slice(0, 8) ?? "—"}</td>
                    <td className="text-xs text-muted-foreground">
                      {row.metadata?.reason ? <span className="text-destructive">{row.metadata.reason}</span> : (row.metadata?.scopes ?? []).join?.(", ") || ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Letzte 100 Ereignisse. Alle Aktionen sind dauerhaft mit Nutzer und Zeitstempel protokolliert.</p>
    </Card>
  );
}

function WebhooksSection() {
  const qc = useQueryClient();
  const list = useServerFn(listWebhookEndpoints);
  const create = useServerFn(createWebhookEndpoint);
  const toggle = useServerFn(toggleWebhookEndpoint);
  const del = useServerFn(deleteWebhookEndpoint);
  const test = useServerFn(sendTestWebhook);
  const { data, isLoading } = useQuery({ queryKey: ["webhook_endpoints"], queryFn: () => list() });
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ secret: string } | null>(null);
  const [name, setName] = useState(""); const [url, setUrl] = useState(""); const [events, setEvents] = useState<string[]>(["lead.created"]);

  const m = useMutation({
    mutationFn: () => create({ data: { name, target_url: url, events } }),
    onSuccess: (r) => { setCreated(r as any); qc.invalidateQueries({ queryKey: ["webhook_endpoints"] }); setName(""); setUrl(""); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler"),
  });

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Outbound Webhook-Endpunkte</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setCreated(null); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="h-4 w-4 mr-1" /> Neuer Endpunkt</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Webhook-Endpunkt anlegen</DialogTitle></DialogHeader>
            {!created ? (
              <div className="space-y-3">
                <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
                <div><Label>Ziel-URL</Label><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." /></div>
                <div>
                  <Label>Events</Label>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {ALL_EVENTS.map((s) => (
                      <Badge key={s} variant={events.includes(s) ? "default" : "outline"} className="cursor-pointer"
                        onClick={() => setEvents(events.includes(s) ? events.filter((x) => x !== s) : [...events, s])}>{s}</Badge>
                    ))}
                  </div>
                </div>
                <DialogFooter><Button onClick={() => m.mutate()} disabled={!name || !url || events.length === 0 || m.isPending}>Erstellen</Button></DialogFooter>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Signatur-Secret <strong>einmalig</strong> sichern. Nicht erneut einsehbar.</p>
                <div className="flex gap-2"><Input readOnly value={created.secret} className="font-mono text-xs" />
                  <Button variant="outline" size="icon" onClick={() => copy(created.secret)}><Copy className="h-4 w-4" /></Button></div>
                <p className="text-xs text-muted-foreground">Header pro Request: <code>X-Anwalt-Signature: t=&lt;ts&gt;,v1=&lt;hmac_sha256(ts.body)&gt;</code></p>
                <DialogFooter><Button onClick={() => setOpen(false)}>Fertig</Button></DialogFooter>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Lädt …</p> :
       !data?.length ? <p className="text-sm text-muted-foreground">Noch keine Endpunkte.</p> : (
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-muted-foreground"><tr>
            <th className="text-left py-2">Name</th><th className="text-left">URL</th><th className="text-left">Events</th><th>Aktiv</th><th></th>
          </tr></thead>
          <tbody>
            {(data as any[]).map((e) => (
              <tr key={e.id} className="border-t">
                <td className="py-2">{e.name}</td>
                <td className="font-mono text-xs truncate max-w-[260px]">{e.target_url}</td>
                <td><div className="flex flex-wrap gap-1">{(e.subscribed_events ?? []).map((s: string) => <Badge key={s} variant="secondary">{s}</Badge>)}</div></td>
                <td className="text-center"><Switch checked={e.is_active} onCheckedChange={(v) => toggle({ data: { id: e.id, active: v } }).then(() => qc.invalidateQueries({ queryKey: ["webhook_endpoints"] }))} /></td>
                <td className="text-right space-x-1">
                  <Button variant="ghost" size="sm" onClick={() => test({ data: { endpoint_id: e.id } }).then(() => { toast.success("Test eingereiht"); qc.invalidateQueries({ queryKey: ["webhook_deliveries"] }); })}><Send className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => del({ data: { id: e.id } }).then(() => qc.invalidateQueries({ queryKey: ["webhook_endpoints"] }))}><Trash2 className="h-4 w-4" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function DeliveriesSection() {
  const qc = useQueryClient();
  const list = useServerFn(listRecentDeliveries);
  const { data, isFetching } = useQuery({ queryKey: ["webhook_deliveries"], queryFn: () => list(), refetchInterval: 10000 });
  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Letzte Webhook-Auslieferungen</h3>
        <Button variant="ghost" size="sm" onClick={() => qc.invalidateQueries({ queryKey: ["webhook_deliveries"] })}><RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /></Button>
      </div>
      {!data?.length ? <p className="text-sm text-muted-foreground">Keine Einträge.</p> : (
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-muted-foreground"><tr>
            <th className="text-left py-2">Zeit</th><th className="text-left">Endpunkt</th><th className="text-left">Event</th><th>Versuche</th><th>Status</th><th>HTTP</th>
          </tr></thead>
          <tbody>
            {(data as any[]).map((d) => (
              <tr key={d.id} className="border-t">
                <td className="py-2 text-xs text-muted-foreground">{new Date(d.created_at).toLocaleString("de-DE")}</td>
                <td>{d.webhook_endpoints?.name ?? "—"}</td>
                <td><Badge variant="secondary">{d.event_type}</Badge></td>
                <td className="text-center">{d.attempt_count}</td>
                <td className="text-center">
                  {d.status === "success" ? <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100"><CheckCircle2 className="h-3 w-3 mr-1" />Erfolg</Badge>
                   : d.status === "failed" ? <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Fehler</Badge>
                   : <Badge variant="outline">{d.status}</Badge>}
                </td>
                <td className="text-center text-muted-foreground text-xs">{d.response_status ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function InboundLogSection() {
  const list = useServerFn(listRecentApiRequests);
  const { data } = useQuery({ queryKey: ["api_requests"], queryFn: () => list(), refetchInterval: 15000 });
  return (
    <Card className="p-5 space-y-3">
      <h3 className="font-medium">Letzte Inbound-Requests</h3>
      {!data?.length ? <p className="text-sm text-muted-foreground">Keine Einträge.</p> : (
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-muted-foreground"><tr>
            <th className="text-left py-2">Zeit</th><th className="text-left">Client</th><th className="text-left">Endpoint</th><th>Status</th><th>Erfolg</th>
          </tr></thead>
          <tbody>
            {(data as any[]).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="py-2 text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("de-DE")}</td>
                <td>{r.api_clients?.name ?? "—"}</td>
                <td className="font-mono text-xs">{r.method} {r.endpoint}</td>
                <td className="text-center">{r.status_code}</td>
                <td className="text-center">{r.success ? <CheckCircle2 className="h-4 w-4 text-emerald-600 inline" /> : <XCircle className="h-4 w-4 text-destructive inline" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
