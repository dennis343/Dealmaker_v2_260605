import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Eye, EyeOff, Copy, RefreshCw, Send, Trash2, ShieldCheck, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import {
  listApiKeys, upsertApiKey, rotateWebhookSecret,
  sendFacebookTestEvent, getWebhookCounts, getGoogleQueueStats,
  getDemoDataStats, cleanupDemoData,
} from "@/lib/marketing-analytics.functions";
import { copyToClipboard } from "@/lib/clipboard";

export const Route = createFileRoute("/_authenticated/admin/marketing-integrations")({
  component: MarketingIntegrationsPage,
});

type GroupDef = {
  platform: "facebook" | "google_ads" | "ga4" | "linkedin";
  title: string;
  description: string;
  fields: { key: string; label: string; placeholder?: string; optional?: boolean }[];
};

const GROUPS: GroupDef[] = [
  {
    platform: "facebook",
    title: "Facebook / Meta CAPI",
    description: "Conversion API – sendet Lead-Events serverseitig an Meta.",
    fields: [
      { key: "pixel_id", label: "Pixel ID", placeholder: "1234567890" },
      { key: "access_token", label: "Access Token", placeholder: "EAAB…" },
      { key: "test_event_code", label: "Test Event Code", placeholder: "TEST12345", optional: true },
    ],
  },
  {
    platform: "google_ads",
    title: "Google Ads (Offline Conversions)",
    description: "Lädt eingehende Klicks (gclid/gbraid/wbraid) als Offline-Conversion zu Google Ads hoch. Cron läuft alle 15 Minuten.",
    fields: [
      { key: "developer_token", label: "Developer Token" },
      { key: "customer_id", label: "Customer ID (nur Ziffern)", placeholder: "1234567890" },
      { key: "login_customer_id", label: "Login Customer ID (MCC, optional)", optional: true },
      { key: "conversion_action_id", label: "Conversion Action ID" },
      { key: "currency_code", label: "Währung (ISO)", placeholder: "EUR" },
      { key: "oauth_client_id", label: "OAuth Client ID" },
      { key: "oauth_client_secret", label: "OAuth Client Secret" },
      { key: "oauth_refresh_token", label: "OAuth Refresh Token" },
    ],
  },
  {
    platform: "ga4",
    title: "Google Analytics 4",
    description: "Sendet generate_lead Events via Measurement Protocol.",
    fields: [
      { key: "measurement_id", label: "Measurement ID", placeholder: "G-XXXXXXXXXX" },
      { key: "api_secret", label: "API Secret" },
    ],
  },
  {
    platform: "linkedin",
    title: "LinkedIn Conversions API",
    description: "Überträgt gewonnene Deals via Conversions API an LinkedIn (Match über li_fat_id oder gehashte E-Mail). Cron alle 15 Minuten.",
    fields: [
      { key: "access_token", label: "Access Token", placeholder: "AQX…" },
      { key: "conversion_urn", label: "Conversion URN", placeholder: "urn:lla:llaPartnerConversion:1234567" },
      { key: "currency_code", label: "Währung (ISO)", placeholder: "EUR", optional: true },
      { key: "partner_id", label: "Partner ID (optional, Referenz)", optional: true },
    ],
  },
];

function MarketingIntegrationsPage() {
  const fetchKeys = useServerFn(listApiKeys);
  const fetchCounts = useServerFn(getWebhookCounts);
  const fetchQueue = useServerFn(getGoogleQueueStats);
  const upsert = useServerFn(upsertApiKey);
  const rotate = useServerFn(rotateWebhookSecret);
  const sendTest = useServerFn(sendFacebookTestEvent);
  const fetchDemo = useServerFn(getDemoDataStats);
  const cleanupDemo = useServerFn(cleanupDemoData);
  const qc = useQueryClient();

  const keysQ = useQuery({ queryKey: ["mi", "keys"], queryFn: () => fetchKeys() });
  const countsQ = useQuery({ queryKey: ["mi", "counts"], queryFn: () => fetchCounts(), refetchInterval: 30_000 });
  const queueQ = useQuery({ queryKey: ["mi", "queue"], queryFn: () => fetchQueue(), refetchInterval: 60_000 });
  const demoQ = useQuery({ queryKey: ["mi", "demo"], queryFn: () => fetchDemo() });

  const upsertMut = useMutation({
    mutationFn: (v: { platform: any; key_name: string; key_value: string | null }) => upsert({ data: v }),
    onSuccess: () => { toast.success("Gespeichert"); qc.invalidateQueries({ queryKey: ["mi", "keys"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Fehler beim Speichern"),
  });
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const rotateMut = useMutation({
    mutationFn: () => rotate(),
    onSuccess: (r: any) => {
      // Defensiv: TanStack-Versionen geben mal direkt das Result, mal `{ result }` zurück.
      const token: string | undefined = r?.token ?? r?.result?.token ?? r?.data?.token;
      console.log("[rotateWebhookSecret] client received:", r);
      if (token) {
        setRevealedToken(token);
        toast.success("Neues Secret erzeugt – jetzt kopieren, wird nicht erneut angezeigt.");
      } else {
        toast.error("Kein Token zurückgegeben.", { description: JSON.stringify(r).slice(0, 200) });
      }
      qc.invalidateQueries({ queryKey: ["mi", "keys"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Rotation fehlgeschlagen"),
  });
  const testMut = useMutation({
    mutationFn: () => sendTest(),
    onSuccess: (r: any) => r.ok ? toast.success(r.message) : toast.error(r.message),
    onError: (e: any) => toast.error(e?.message ?? "Test fehlgeschlagen"),
  });
  const cleanupMut = useMutation({
    mutationFn: () => cleanupDemo(),
    onSuccess: (r: any) => {
      toast.success(`${r.deleted.deals} Deals & ${r.deleted.contacts} Kontakte entfernt`);
      qc.invalidateQueries({ queryKey: ["mi", "demo"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Löschen fehlgeschlagen"),
  });

  const keysByPlatform = useMemo(() => {
    const map = new Map<string, Map<string, any>>();
    for (const k of keysQ.data?.keys ?? []) {
      if (!map.has(k.platform)) map.set(k.platform, new Map());
      map.get(k.platform)!.set(k.key_name, k);
    }
    return map;
  }, [keysQ.data]);

  const webhookEntry = keysByPlatform.get("webhook")?.get("secret_token");
  const webhookSecretSet = !!webhookEntry?.key_value; // "__set__" sentinel from server
  const webhookUpdatedAt = webhookEntry?.updated_at as string | undefined;
  const webhookUrl = typeof window !== "undefined"
    ? `${window.location.origin}/api/public/cam-lead-webhook`
    : "/api/public/cam-lead-webhook";

  if (keysQ.isLoading) {
    return <div className="space-y-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-40" />)}</div>;
  }
  if (keysQ.error) {
    return (
      <Card><CardContent className="p-6 text-sm text-destructive">
        Zugriff verweigert: nur Admins können Marketing-Integrationen verwalten.
      </CardContent></Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl">Marketing-Integrationen</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          Verwaltet den Webhook-Endpoint für eingehende Marketing-Leads (Homepage / n8n) sowie
          die ausgehenden Conversion-Events an Werbe-Plattformen.
        </p>
      </div>

      {/* Webhook */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Eingehender Webhook</CardTitle>
          <CardDescription>Konfiguration für die CAM Marketing-Pipeline (Homepage / n8n → CRM).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Webhook-URL (POST, JSON)</Label>
            <div className="flex gap-2">
              <Input readOnly value={webhookUrl} className="font-mono text-xs" />
              <Button type="button" variant="outline" size="icon"
                onClick={() => { if (copyToClipboard(webhookUrl)) toast.success("URL kopiert"); else toast.error("Kopieren nicht möglich"); }}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Bearer-Secret-Token</Label>
            <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
              {webhookSecretSet ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-mono text-muted-foreground">•••••••••••••••••••••••••</span>
                  <span className="text-xs text-muted-foreground">
                    aktiv{webhookUpdatedAt ? ` · gesetzt am ${new Date(webhookUpdatedAt).toLocaleString("de-DE")}` : ""}
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span className="text-xs text-muted-foreground">Kein Token gesetzt – jetzt erzeugen.</span>
                </>
              )}
              <div className="ml-auto">
                <Button type="button" variant="outline" size="sm" disabled={rotateMut.isPending}
                  onClick={() => {
                    if (webhookSecretSet && !confirm("Aktuellen Token sofort ungültig machen und neuen generieren? Der alte Token wird sofort abgewiesen.")) return;
                    rotateMut.mutate();
                  }}>
                  <RefreshCw className={`h-4 w-4 mr-1 ${rotateMut.isPending ? "animate-spin" : ""}`} />
                  {webhookSecretSet ? "Neu generieren" : "Token erzeugen"}
                </Button>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Aus Sicherheitsgründen wird der Token nur <strong>einmalig direkt nach der Erstellung</strong> angezeigt. Danach ist er nur noch durch Rotation ersetzbar.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <Badge variant="outline">Eingang</Badge>
            <span>{countsQ.data?.total ?? 0} Aufrufe gesamt · {countsQ.data?.errors ?? 0} Fehler</span>
            {countsQ.data?.lastSuccess && (
              <span>· letzter Erfolg: {new Date(countsQ.data.lastSuccess).toLocaleString("de-DE")}</span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Demo-Daten */}
      {(demoQ.data?.total ?? 0) > 0 && (
        <Card className="border-amber-500/40">
          <CardHeader>
            <CardTitle className="text-base">Demo-Daten</CardTitle>
            <CardDescription>
              Aktuell aktive Demo-Datensätze (Kontakte/Deals mit Präfix „Demo Lead"
              und Spend-Einträge mit Notiz „Demo-Daten"). Vor Live-Betrieb entfernen.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-muted-foreground">
              <strong>{demoQ.data?.deals}</strong> Deals ·{" "}
              <strong>{demoQ.data?.contacts}</strong> Kontakte ·{" "}
              <strong>{demoQ.data?.spend}</strong> Spend-Zeilen
            </div>
            <Button
              type="button" variant="destructive" size="sm" disabled={cleanupMut.isPending}
              onClick={() => {
                if (!confirm("Alle Demo-Daten unwiderruflich löschen?")) return;
                cleanupMut.mutate();
              }}>
              <Trash2 className="h-4 w-4 mr-1" />
              {cleanupMut.isPending ? "Lösche…" : "Demo-Daten löschen"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Outbound Plattformen */}
      {GROUPS.map((g) => {
        const isFacebook = g.platform === "facebook";
        return (
          <Card key={g.platform}>
            <CardHeader>
              <CardTitle className="text-base">{g.title}</CardTitle>
              <CardDescription>{g.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {g.fields.map((f) => {
                const current = keysByPlatform.get(g.platform)?.get(f.key)?.key_value ?? "";
                return (
                  <KeyEditor
                    key={f.key}
                    label={f.label + (f.optional ? " (optional)" : "")}
                    placeholder={f.placeholder}
                    value={current}
                    onSave={(v) => upsertMut.mutate({ platform: g.platform, key_name: f.key, key_value: v || null })}
                    saving={upsertMut.isPending}
                  />
                );
              })}

              {isFacebook && (
                <div className="pt-2">
                  <Button type="button" variant="secondary" size="sm" disabled={testMut.isPending} onClick={() => testMut.mutate()}>
                    <Send className={`h-4 w-4 mr-1 ${testMut.isPending ? "animate-pulse" : ""}`} />
                    Test-Event senden
                  </Button>
                </div>
              )}

              {g.platform === "google_ads" && (
                <div className="text-xs text-muted-foreground pt-2">
                  Queue: <strong>{queueQ.data?.pending ?? 0}</strong> ausstehend ·{" "}
                  <strong>{queueQ.data?.uploaded ?? 0}</strong> hochgeladen ·{" "}
                  <strong>{queueQ.data?.error ?? 0}</strong> Fehler
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      <Dialog open={!!revealedToken} onOpenChange={(o) => { if (!o) setRevealedToken(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              Neuer Webhook-Token
            </DialogTitle>
            <DialogDescription>
              Dieser Token wird <strong>nur jetzt einmalig angezeigt</strong>. Bitte sofort sicher kopieren und in n8n / der Homepage-Konfiguration hinterlegen. Nach Schließen ist er nicht mehr abrufbar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-md border bg-muted/40 p-3">
              <code
                className="block break-all font-mono text-xs cursor-text select-all"
                onClick={(e) => {
                  const range = document.createRange();
                  range.selectNodeContents(e.currentTarget);
                  const sel = window.getSelection();
                  sel?.removeAllRanges();
                  sel?.addRange(range);
                }}
              >{revealedToken}</code>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => {
                if (!revealedToken) return;
                if (copyToClipboard(revealedToken)) toast.success("Token kopiert");
                else toast.error("Kopieren nicht möglich – bitte manuell markieren");
              }}>
                <Copy className="h-4 w-4 mr-1" /> Token kopieren
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => {
                if (!revealedToken) return;
                if (copyToClipboard(`Authorization: Bearer ${revealedToken}`)) toast.success("Header kopiert");
                else toast.error("Kopieren nicht möglich – bitte manuell markieren");
              }}>
                <Copy className="h-4 w-4 mr-1" /> Als Authorization-Header
              </Button>
            </div>
            <p className="text-[11px] text-amber-700 dark:text-amber-400">
              Tipp: Im Passwort-Manager oder n8n-Credential ablegen. Wenn verloren, einfach neu generieren – der alte wird sofort ungültig.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setRevealedToken(null)}>
              Verstanden, schließen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SecretField({ label, value, onCopy, actions, empty }: {
  label: string; value: string; onCopy: () => void; actions?: React.ReactNode; empty?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          readOnly
          value={value || ""}
          placeholder={empty}
          type={show ? "text" : "password"}
          className="font-mono text-xs flex-1 min-w-0"
        />
        <Button type="button" variant="outline" size="icon" onClick={() => setShow(s => !s)}>
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
        <Button type="button" variant="outline" size="icon" onClick={onCopy} disabled={!value}>
          <Copy className="h-4 w-4" />
        </Button>
        {actions}
      </div>
    </div>
  );
}

function KeyEditor({ label, value, onSave, saving, placeholder }: {
  label: string; value: string; placeholder?: string;
  onSave: (v: string) => void; saving?: boolean;
}) {
  const [local, setLocal] = useState(value);
  const [show, setShow] = useState(false);
  useEffect(() => { setLocal(value); }, [value]);
  const dirty = local !== value;
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          value={local}
          placeholder={placeholder}
          onChange={(e) => setLocal(e.target.value)}
          type={show ? "text" : "password"}
          className="font-mono text-xs flex-1 min-w-0"
        />
        <Button type="button" variant="outline" size="icon" onClick={() => setShow(s => !s)}>
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
        <Button type="button" size="sm" disabled={!dirty || saving} onClick={() => onSave(local.trim())}>
          Speichern
        </Button>
      </div>
    </div>
  );
}
