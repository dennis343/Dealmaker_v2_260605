import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { loadTelephonyConfig, saveTelephonyConfig, type TelephonyConfig } from "@/lib/telephony";
import { saveTelephonyIntegration, testTelephonyConnection, getTelephonyWebhookUrl } from "@/lib/telephony-api.functions";
import { Phone, CheckCircle2, AlertTriangle, Copy, Webhook, Sparkles, Shield, Check, X } from "lucide-react";
import { ModuleIntro } from "@/components/ModuleIntro";
import { Checkbox } from "@/components/ui/checkbox";
import { useProviderCapsCatalog, useTelephonyCaps } from "@/lib/telephonyCapabilities";

export const Route = createFileRoute("/_authenticated/admin/telephony")({ component: TelephonyAdmin });

type IntegrationRow = {
  id?: string;
  provider: "placetel" | "sipgate" | "twilio" | "generic";
  display_name?: string | null;
  is_active?: boolean;
  api_base_url?: string | null;
  api_token?: string | null;
  api_username?: string | null;
  api_password?: string | null;
  default_caller_id?: string | null;
  default_from_number?: string | null;
  clicktodial_url_template?: string | null;
  central_from_enabled?: boolean;
  central_from_number?: string | null;
  central_from_label?: string | null;
  central_from_caller_id?: string | null;
  central_from_allow_user_override?: boolean;
  last_test_at?: string | null;
  last_test_ok?: boolean | null;
  last_test_message?: string | null;
  webhook_last_event_at?: string | null;
  webhook_last_error?: string | null;
  consent_announcement_enabled?: boolean;
  consent_announcement_text?: string | null;
  consent_announcement_voice?: string | null;
  consent_announcement_lang?: string | null;
  consent_announcement_pause_sec?: number | null;
  consent_skip_if_returning?: boolean;
};

const PROVIDER_HELP: Record<string, { docs: string; tokenLabel: string; baseDefault?: string; webhookHint: string }> = {
  placetel: {
    docs: "https://www.placetel.de/api-dokumentation",
    tokenLabel: "API-Token",
    baseDefault: "https://api.placetel.de/v2",
    webhookHint: "Power Dialer nutzt Placetel REST API v2: POST https://api.placetel.de/v2/calls mit Authorization: Bearer <API-Token> und JSON { sipuid, target }. 401 bedeutet Token/Web-API nicht gültig; 404 bedeutet meist falsche Basis-URL oder SIP-UID gehört nicht zu diesem Placetel-Konto. Zusätzlich im Placetel-Backend unter ‚Notify-API / Webhooks' die untenstehende URL (mit ?token=…) eintragen und die Events IncomingCall, OutgoingCall, Ringing, CallAccepted, CallEstablished, Hangup und CallTerminated abonnieren.",
  },
  sipgate: {
    docs: "https://api.sipgate.com",
    tokenLabel: "API-Token / OAuth-Token",
    webhookHint: "URL als Push-Webhook in der sipgate-Konfiguration hinterlegen.",
  },
  twilio: {
    docs: "https://www.twilio.com/docs/voice/api",
    tokenLabel: "Auth-Token",
    webhookHint: "URL als ‚Status Callback' der ausgehenden Calls eintragen. Twilio sendet form-urlencoded.",
  },
  generic: {
    docs: "",
    tokenLabel: "Bearer-Token",
    webhookHint: "Generischer JSON-Webhook mit HMAC-Signatur im Header X-Telephony-Signature.",
  },
};

function TelephonyAdmin() {
  const { membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const qc = useQueryClient();

  const saveFn = useServerFn(saveTelephonyIntegration);
  const testFn = useServerFn(testTelephonyConnection);
  const webhookFn = useServerFn(getTelephonyWebhookUrl);

  // Click-to-dial fallback (legacy)
  const { data: legacy } = useQuery({
    queryKey: ["telephony-legacy", orgId],
    enabled: !!orgId,
    queryFn: () => loadTelephonyConfig(orgId!),
  });
  const [legacyCfg, setLegacyCfg] = useState<TelephonyConfig>({ provider: "tel" });
  useEffect(() => { if (legacy) setLegacyCfg(legacy); }, [legacy]);
  const saveLegacy = useMutation({
    mutationFn: () => saveTelephonyConfig(orgId!, legacyCfg),
    onSuccess: () => { toast.success("Click-to-Dial-Fallback gespeichert"); qc.invalidateQueries({ queryKey: ["telephony-legacy"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  // API integration
  const { data: integration, isLoading } = useQuery({
    queryKey: ["telephony-integration", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data } = await supabase.from("telephony_integrations" as any)
        .select("*").eq("organization_id", orgId!).maybeSingle();
      return (data as IntegrationRow | null) ?? null;
    },
  });
  const { data: webhook } = useQuery({
    queryKey: ["telephony-webhook", orgId],
    enabled: !!orgId,
    queryFn: () => webhookFn(),
  });

  const [row, setRow] = useState<IntegrationRow>({ provider: "placetel", is_active: true });
  useEffect(() => { if (integration) setRow(integration); }, [integration]);

  const save = useMutation({
    mutationFn: () => saveFn({
      data: {
        provider: row.provider,
        display_name: row.display_name ?? null,
        is_active: row.is_active ?? true,
        api_base_url: row.api_base_url ?? null,
        api_token: row.api_token?.trim() ? row.api_token : undefined,
        api_username: row.api_username?.trim() ? row.api_username : undefined,
        api_password: row.api_password?.trim() ? row.api_password : undefined,
        default_caller_id: row.default_caller_id ?? null,
        default_from_number: row.default_from_number ?? null,
        clicktodial_url_template: row.clicktodial_url_template ?? null,
        central_from_enabled: row.central_from_enabled ?? false,
        central_from_number: row.central_from_number ?? null,
        central_from_label: row.central_from_label ?? null,
        central_from_caller_id: row.central_from_caller_id ?? null,
        central_from_allow_user_override: row.central_from_allow_user_override ?? true,
      },
    }),
    onSuccess: () => {
      toast.success("API-Integration gespeichert");
      qc.invalidateQueries({ queryKey: ["telephony-integration"] });
      qc.invalidateQueries({ queryKey: ["telephony-webhook"] });
      qc.invalidateQueries({ queryKey: ["org-central-from"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Fehler"),
  });

  const test = useMutation({
    mutationFn: () => testFn(),
    onSuccess: (r: any) => {
      if (r?.ok) toast.success("Verbindung OK – " + (r.message ?? ""));
      else toast.error("Verbindung fehlgeschlagen: " + (r?.message ?? ""));
      qc.invalidateQueries({ queryKey: ["telephony-integration"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Fehler"),
  });

  if (!hasPermission("manage_system_settings")) {
    return <div className="p-6 text-sm text-muted-foreground">Keine Berechtigung.</div>;
  }
  if (isLoading) return <div className="p-6">Lädt …</div>;

  const help = PROVIDER_HELP[row.provider];
  const baseOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const fullWebhookUrl = webhook?.url ? `${baseOrigin}${webhook.url}` : "";
  // Für Anbieter ohne Signatur (z. B. Placetel Notify-API) wird der Secret-Token
  // direkt in die URL gehängt — der Endpoint akzeptiert ?token=<secret> als
  // Authentifizierungs-Fallback. Damit „funktioniert die URL einfach".
  const tokenWebhookUrl =
    webhook?.url && webhook?.secret
      ? `${baseOrigin}${webhook.url}?token=${encodeURIComponent(webhook.secret)}`
      : "";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl flex items-center gap-2"><Phone className="h-6 w-6" /> Telefonie</h2>
        <p className="text-sm text-muted-foreground mt-1">
          API-Integration zum Telefoniesystem. Aktiv ermöglicht der Power Dialer echte Click-to-Call-Auslösung,
          erfasst Call-IDs, Klingel-/Antwort-/Endzeiten automatisch und legt Anruf-Datensätze ohne manuellen Aufwand an.
        </p>
      </div>
      <ProviderCapabilitiesCard
        activeProvider={row.provider}
        onSelectProvider={(p) => setRow({ ...row, provider: p as IntegrationRow["provider"] })}
      />


      <ModuleIntro
        storageKey="admin-telephony-group"
        title='Was steckt im Bereich „Telefonie & Calls"?'
        lede="Wir haben alle Telefonie-Themen unter einem Dach gebündelt – von der reinen Anschaltung der Telefonanlage bis zur KI-gestützten Gesprächsanalyse. Du musst nicht mehr zwischen mehreren Admin-Punkten springen."
        benefits={[
          "Konfiguration: Anbindung an Sipgate, Placetel, Twilio o. ä. – Click-to-Call und automatische Anrufprotokolle.",
          "Anruf-Audit: Lückenlose Liste aller per API ausgelösten Calls und eingegangener Webhook-Events – ideal zur Fehlersuche.",
          "Call-Coach: Live-KI-Coaching während Gesprächen plus Snapshots vergangener Sitzungen mit Empfehlungen und Risiken.",
          "Aufnahme-Regeln: Zentrale Steuerung, wann Gespräche aufgezeichnet werden und wann Einwilligung Pflicht ist (DSGVO-konform).",
          "Virtueller Agent (Fonio): KI-Agent für Outbound-Qualifizierung, Inbound-Annahme und Voicemail – entlastet das Team rund um die Uhr.",
        ]}
        footnote='Alle fünf Unterseiten erreichst du links über die zusammengeklappte Gruppe „Telefonie & Calls".'
        defaultOpen={false}
      />

      {orgId && (
        <ConsentSection
          orgId={orgId}
          row={row}
          setRow={setRow}
        />
      )}

      <Card className="p-5 space-y-4 max-w-3xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> API-Integration (empfohlen)</h3>
          <div className="flex items-center gap-2">
            <Switch checked={!!row.is_active} onCheckedChange={(v) => setRow({ ...row, is_active: v })} />
            <span className="text-xs text-muted-foreground">{row.is_active ? "Aktiv" : "Inaktiv"}</span>
          </div>
        </div>

        {row.provider === "placetel" && (
          <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1">
            <div className="font-medium text-foreground">Outreach-Endpoint</div>
            <div className="font-mono break-all">POST {(row.api_base_url?.replace(/\/$/, "") || PROVIDER_HELP.placetel.baseDefault)}/calls</div>
            <div className="font-mono break-all">Authorization: Bearer &lt;API-Token&gt;</div>
            <div className="font-mono break-all">Body: {`{"sipuid":"${row.default_caller_id || "<SIP-UID>"}","target":"<Zielnummer>"}`}</div>
            <p className="text-muted-foreground">
              Der Verbindungs-Test ruft nacheinander GET <code>/sip_users</code>, <code>/users</code>, <code>/me</code> gegen{" "}
              {(row.api_base_url?.replace(/\/$/, "") || PROVIDER_HELP.placetel.baseDefault)} auf, akzeptiert das erste 2xx als Erfolg
              und prüft zusätzlich, ob die hinterlegte SIP-UID „{row.default_caller_id || "<leer>"}" in <code>/sip_users</code> existiert.
              Ein 404 auf einem einzelnen Pfad ist also unkritisch, solange ein anderer Pfad antwortet.
            </p>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Anbieter</Label>
            <Select value={row.provider} onValueChange={(v) => setRow({ ...row, provider: v as any, api_base_url: row.api_base_url ?? PROVIDER_HELP[v]?.baseDefault ?? null })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="placetel">Placetel</SelectItem>
                <SelectItem value="sipgate">sipgate</SelectItem>
                <SelectItem value="twilio">Twilio</SelectItem>
                <SelectItem value="generic">Generischer REST-Endpoint</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Anzeigename (optional)</Label>
            <Input value={row.display_name ?? ""} onChange={(e) => setRow({ ...row, display_name: e.target.value })} placeholder="z. B. Placetel Anwalt" />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>API-Basis-URL</Label>
            <Input value={row.api_base_url ?? ""} onChange={(e) => setRow({ ...row, api_base_url: e.target.value })} placeholder={help.baseDefault ?? "https://…"} />
          </div>
          <div>
            <Label>{help.tokenLabel}</Label>
            <Input type="password" value={row.api_token ?? ""} onChange={(e) => setRow({ ...row, api_token: e.target.value })} placeholder={integration?.id ? "leer lassen = bestehendes Token behalten" : "Bearer-Token"} />
          </div>
        </div>

        {row.provider === "twilio" && (
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <Label>Account SID</Label>
              <Input value={row.api_username ?? ""} onChange={(e) => setRow({ ...row, api_username: e.target.value })} />
            </div>
            <div>
              <Label>Auth Token</Label>
              <Input type="password" value={row.api_password ?? ""} onChange={(e) => setRow({ ...row, api_password: e.target.value })} />
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Standard-SIP-User / Caller-ID</Label>
            <Input value={row.default_caller_id ?? ""} onChange={(e) => setRow({ ...row, default_caller_id: e.target.value })} placeholder="z. B. 7771234567@fpbx.de" />
            {row.provider === "placetel" && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Placetel erwartet hier die SIP-UID des Telefons, das zuerst klingeln soll.
              </p>
            )}
          </div>
          <div>
            <Label>Standard-Absendernummer</Label>
            <Input value={row.default_from_number ?? ""} onChange={(e) => setRow({ ...row, default_from_number: e.target.value })} placeholder="+49…" />
          </div>
        </div>

        <div>
          <Label>Click-to-Dial URL-Template (optional Fallback)</Label>
          <Textarea rows={2} value={row.clicktodial_url_template ?? ""} onChange={(e) => setRow({ ...row, clicktodial_url_template: e.target.value })}
            placeholder="https://api.placetel.de/api/clickDial?username=USER&password=PW&from=200&to={{number_e164}}" />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Speichern …" : "API-Integration speichern"}</Button>
          <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending || !row.id}>{test.isPending ? "Teste …" : "Verbindung testen"}</Button>
          {integration?.last_test_at && (
            <Badge variant={integration.last_test_ok ? "default" : "destructive"} className="gap-1">
              {integration.last_test_ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
              {integration.last_test_message ?? (integration.last_test_ok ? "OK" : "Fehler")}
            </Badge>
          )}
        </div>
      </Card>

      {/* Zentrale Org-Absendernummer */}
      <Card className="p-5 space-y-4 max-w-3xl">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="font-serif text-lg flex items-center gap-2">
              <Phone className="h-4 w-4 text-primary" /> Zentrale Absendernummer
            </h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
              Eine zentrale Org-weite Telefonnummer, auf die Vertriebler im Lead-Detail oder Power-Dialer
              umschalten können, falls die eigene Nummer beim Lead blockiert wird oder nicht mehr angenommen wird.
              Wirkt nur, wenn die API-Integration oben aktiv ist — der Anruf wird dann serverseitig über den
              Anbieter ({row.provider}) mit dieser Nummer als Absender ausgelöst.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Switch
              checked={!!row.central_from_enabled}
              onCheckedChange={(v) => setRow({ ...row, central_from_enabled: v })}
            />
            <span className="text-xs text-muted-foreground">{row.central_from_enabled ? "Aktiv" : "Inaktiv"}</span>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Zentrale Nummer (E.164)</Label>
            <Input
              value={row.central_from_number ?? ""}
              onChange={(e) => setRow({ ...row, central_from_number: e.target.value })}
              placeholder="+49301234567"
              disabled={!row.central_from_enabled}
            />
          </div>
          <div>
            <Label>Bezeichnung (sichtbar für Vertriebler)</Label>
            <Input
              value={row.central_from_label ?? ""}
              onChange={(e) => setRow({ ...row, central_from_label: e.target.value })}
              placeholder="z. B. Vertriebs-Hotline Berlin"
              disabled={!row.central_from_enabled}
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Optionale Nebenstelle / Caller-ID</Label>
            <Input
              value={row.central_from_caller_id ?? ""}
              onChange={(e) => setRow({ ...row, central_from_caller_id: e.target.value })}
              placeholder="z. B. 100 (leer = Nummer direkt nutzen)"
              disabled={!row.central_from_enabled}
            />
          </div>
          <div className="flex items-center justify-between border rounded-md px-3 py-2">
            <div>
              <Label className="text-xs">Vertriebler dürfen umschalten</Label>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Aus → Nummer ist nur intern hinterlegt, nicht im CallButton wählbar.
              </p>
            </div>
            <Switch
              checked={row.central_from_allow_user_override !== false}
              onCheckedChange={(v) => setRow({ ...row, central_from_allow_user_override: v })}
              disabled={!row.central_from_enabled}
            />
          </div>
        </div>

        <div className="text-[11px] text-muted-foreground border-l-2 border-amber-500/40 bg-amber-500/5 px-3 py-2 rounded">
          Hinweis: Damit die zentrale Nummer beim Lead wirklich angezeigt wird, muss sie beim Anbieter
          ({row.provider}) als zulässige Absendernummer (Caller-ID) für den API-Token freigeschaltet sein.
        </div>

        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Speichern …" : "Zentrale Nummer speichern"}
          </Button>
        </div>
      </Card>

      {/* Webhook */}
      <Card className="p-5 space-y-3 max-w-3xl">
        <h3 className="font-serif text-lg flex items-center gap-2"><Webhook className="h-4 w-4" /> Webhook-Endpoint</h3>
        <p className="text-sm text-muted-foreground">{help.webhookHint}</p>
        <div className="space-y-2">
          <Label className="text-xs">Webhook-URL inkl. Token (empfohlen für Placetel & Anbieter ohne Signatur)</Label>
          <div className="flex gap-2">
            <Input readOnly value={tokenWebhookUrl} className="font-mono text-xs" />
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(tokenWebhookUrl); toast.success("Kopiert"); }}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Diese komplette URL einfach in der Notify-API von Placetel (oder vergleichbarem Anbieter) eintragen. Der Token im Query-String authentifiziert die eingehenden Events.
          </p>
        </div>
        <div className="space-y-2">
          <Label className="text-xs">Webhook-URL ohne Token (nur für Anbieter mit HMAC)</Label>
          <div className="flex gap-2">
            <Input readOnly value={fullWebhookUrl} className="font-mono text-xs" />
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(fullWebhookUrl); toast.success("Kopiert"); }}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <Label className="text-xs">HMAC-Secret (alternativ über Header)</Label>
          <div className="flex gap-2">
            <Input readOnly value={webhook?.secret ?? ""} className="font-mono text-xs" />
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(webhook?.secret ?? ""); toast.success("Kopiert"); }}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Wenn der Anbieter Signaturen unterstützt: Header <code>X-Telephony-Signature: hex(HMAC-SHA256(rawBody, secret))</code>.
          </p>
        </div>
        {webhook?.last_event_at && (
          <p className="text-xs text-muted-foreground">Letztes Ereignis: {new Date(webhook.last_event_at).toLocaleString("de-DE")}</p>
        )}
        {webhook?.last_error && (
          <p className="text-xs text-destructive">Letzter Fehler: {webhook.last_error}</p>
        )}
      </Card>

      {/* Legacy Click-to-Dial fallback */}
      <Card className="p-5 space-y-4 max-w-3xl">
        <h3 className="font-serif text-lg">Click-to-Dial Fallback (Browser-Protokoll)</h3>
        <p className="text-sm text-muted-foreground">
          Wird verwendet, wenn keine API-Integration aktiv ist. <code>tel:</code> öffnet das Standardprogramm,
          <code> sipgate:</code>/<code> callto:</code> die jeweilige Desktop-App.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <Label>Provider</Label>
            <Select value={legacyCfg.provider} onValueChange={(v) => setLegacyCfg({ ...legacyCfg, provider: v as any })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="tel">tel: (Systemstandard)</SelectItem>
                <SelectItem value="sipgate">sipgate Desktop</SelectItem>
                <SelectItem value="placetel">Placetel (callto:)</SelectItem>
                <SelectItem value="twilio">Twilio (URL-Template)</SelectItem>
                <SelectItem value="custom">Custom (URL-Template)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>URL-Template (optional)</Label>
            <Input value={legacyCfg.url_template ?? ""} onChange={(e) => setLegacyCfg({ ...legacyCfg, url_template: e.target.value })} placeholder="z. B. https://…/dial?to={{number_e164}}" />
          </div>
        </div>
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => saveLegacy.mutate()} disabled={saveLegacy.isPending}>
            {saveLegacy.isPending ? "Speichern …" : "Fallback speichern"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ============================================================
// Live Coach: Datenschutz & Einwilligung
// ============================================================
const DEFAULT_PHONE_TEXT =
  "Dieses Gespräch wird zu Coaching-Zwecken KI-analysiert. Die Analyse ist nur für den Berater sichtbar. Falls Sie nicht einverstanden sind, teilen Sie dies bitte jetzt mit.";
const DEFAULT_VIDEO_REMINDER =
  '"Dieses Gespräch wird zu Coaching-Zwecken KI-analysiert. Die Hinweise sind nur für mich als Berater sichtbar."';

function ConsentSection({ orgId, row, setRow }: { orgId: string; row: IntegrationRow; setRow: (r: IntegrationRow) => void }) {
  const qc = useQueryClient();

  const { data: videoCfg } = useQuery({
    queryKey: ["live-coach-video-consent-admin", orgId],
    queryFn: async () => {
      const { data } = await supabase
        .from("settings")
        .select("value")
        .eq("organization_id", orgId)
        .eq("key", "live_coach_video_consent")
        .maybeSingle();
      const v = (data?.value ?? {}) as any;
      return {
        method: v.method ?? "manual_confirmation",
        reminder_text: v.reminder_text ?? DEFAULT_VIDEO_REMINDER,
        require_confirmation: v.require_confirmation ?? true,
        auto_chat_message_enabled: v.auto_chat_message_enabled ?? false,
        auto_chat_message_text: v.auto_chat_message_text ?? "Hinweis: Dieses Gespräch wird zu Coaching-Zwecken KI-analysiert. Die Hinweise sind nur für den Berater sichtbar.",
      };
    },
  });
  const [video, setVideo] = useState<any>(null);
  useEffect(() => { if (videoCfg) setVideo(videoCfg); }, [videoCfg]);

  const savePhone = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("telephony_integrations" as any)
        .upsert(
          {
            organization_id: orgId,
            provider: row.provider ?? "placetel",
            consent_announcement_enabled: row.consent_announcement_enabled ?? true,
            consent_announcement_text: row.consent_announcement_text ?? DEFAULT_PHONE_TEXT,
            consent_announcement_voice: row.consent_announcement_voice ?? "alice",
            consent_announcement_lang: row.consent_announcement_lang ?? "de-DE",
            consent_announcement_pause_sec: row.consent_announcement_pause_sec ?? 1,
            consent_skip_if_returning: row.consent_skip_if_returning ?? false,
          },
          { onConflict: "organization_id" },
        );
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Telefonie-Einwilligung gespeichert"); qc.invalidateQueries({ queryKey: ["telephony-integration"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const saveVideo = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("settings")
        .upsert(
          { organization_id: orgId, key: "live_coach_video_consent", value: video },
          { onConflict: "organization_id,key" },
        );
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Video-Einwilligung gespeichert"); qc.invalidateQueries({ queryKey: ["live-coach-video-consent-admin"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Card className="p-5 space-y-5 max-w-3xl border-emerald-300/50">
      <div className="flex items-center gap-2">
        <Shield className="h-5 w-5 text-emerald-600" />
        <h3 className="font-serif text-lg">Datenschutz & Einwilligung</h3>
      </div>
      <p className="text-[11px] text-muted-foreground -mt-2">
        ℹ️ Diese Vorlagen entsprechen gängiger Praxis. Für eine rechtssichere Formulierung empfehlen wir die Prüfung durch einen Datenschutzbeauftragten. §201 StGB und DSGVO Art. 6 sind maßgeblich.
      </p>

      {/* Telephony */}
      <section className="space-y-3">
        <div className="text-xs font-medium uppercase text-muted-foreground">Telefonie-Calls</div>
        <p className="text-xs text-muted-foreground">
          Hinweis wird automatisch zu Beginn jedes Calls an beide Gesprächsparteien abgespielt.
        </p>
        <div className="flex items-center gap-3">
          <Switch
            checked={row.consent_announcement_enabled ?? true}
            onCheckedChange={(v) => setRow({ ...row, consent_announcement_enabled: v })}
          />
          <span className="text-sm">Ansage aktiviert</span>
        </div>
        <div>
          <Label>Ansage-Text</Label>
          <Textarea
            rows={3}
            value={row.consent_announcement_text ?? DEFAULT_PHONE_TEXT}
            onChange={(e) => setRow({ ...row, consent_announcement_text: e.target.value })}
          />
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <Label>TTS-Stimme</Label>
            <Select
              value={row.consent_announcement_voice ?? "alice"}
              onValueChange={(v) => setRow({ ...row, consent_announcement_voice: v })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="alice">Alice (Standard)</SelectItem>
                <SelectItem value="Polly.Marlene">Marlene (DE Neural)</SelectItem>
                <SelectItem value="Polly.Vicki">Vicki (DE Neural)</SelectItem>
                <SelectItem value="Polly.Hans">Hans (DE)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Sprache</Label>
            <Select
              value={row.consent_announcement_lang ?? "de-DE"}
              onValueChange={(v) => setRow({ ...row, consent_announcement_lang: v })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="de-DE">Deutsch (DE)</SelectItem>
                <SelectItem value="en-US">English (US)</SelectItem>
                <SelectItem value="en-GB">English (GB)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Pause nach Ansage (s)</Label>
            <Input
              type="number"
              min={0}
              max={5}
              value={row.consent_announcement_pause_sec ?? 1}
              onChange={(e) => setRow({ ...row, consent_announcement_pause_sec: Number(e.target.value) || 0 })}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <Checkbox
            checked={row.consent_skip_if_returning ?? false}
            onCheckedChange={(v) => setRow({ ...row, consent_skip_if_returning: v === true })}
          />
          <span>Bei bekannten Kontakten kein erneutes Announcement</span>
        </label>
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setRow({
              ...row,
              consent_announcement_enabled: true,
              consent_announcement_text: DEFAULT_PHONE_TEXT,
              consent_announcement_voice: "alice",
              consent_announcement_lang: "de-DE",
              consent_announcement_pause_sec: 1,
              consent_skip_if_returning: false,
            })}
          >Zurücksetzen auf Standard</Button>
          <Button size="sm" onClick={() => savePhone.mutate()} disabled={savePhone.isPending}>
            {savePhone.isPending ? "Speichere…" : "Änderungen sichern"}
          </Button>
        </div>
      </section>

      {/* Video */}
      <section className="space-y-3 border-t pt-4">
        <div className="text-xs font-medium uppercase text-muted-foreground">Video-Calls (Zoom / Google Meet)</div>
        {video && (
          <>
            <div>
              <Label>Methode</Label>
              <Select value={video.method} onValueChange={(v) => setVideo({ ...video, method: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual_confirmation">Manuelle Bestätigung im Pre-Call-Dialog</SelectItem>
                  <SelectItem value="chat_message">Automatische Chat-Nachricht (Zoom/Meet API erforderlich)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Erinnerungs-Text für den Rep</Label>
              <Textarea rows={3} value={video.reminder_text} onChange={(e) => setVideo({ ...video, reminder_text: e.target.value })} />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={!!video.require_confirmation}
                onCheckedChange={(v) => setVideo({ ...video, require_confirmation: v === true })}
              />
              <span>Bestätigung erzwingen (Call-Start-Button bleibt inaktiv bis Checkbox gesetzt)</span>
            </label>

            <div className="space-y-2 rounded border bg-muted/30 p-3">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={!!video.auto_chat_message_enabled}
                  onCheckedChange={(v) => setVideo({ ...video, auto_chat_message_enabled: v === true })}
                />
                <span>Automatische Chat-Nachricht senden (Zoom/Meet API muss verbunden sein)</span>
              </label>
              {video.auto_chat_message_enabled && (
                <Textarea
                  rows={2}
                  value={video.auto_chat_message_text}
                  onChange={(e) => setVideo({ ...video, auto_chat_message_text: e.target.value })}
                />
              )}
            </div>

            <div className="flex justify-end">
              <Button size="sm" onClick={() => saveVideo.mutate()} disabled={saveVideo.isPending}>
                {saveVideo.isPending ? "Speichere…" : "Video-Einstellungen sichern"}
              </Button>
            </div>
          </>
        )}
      </section>

      <ScreenAnalysisSettings orgId={orgId} />
    </Card>
  );
}

// ============================================================
// Bildschirm-Analyse (Beta) — nur für Videocalls
// ============================================================
function ScreenAnalysisSettings({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const { data: cfg } = useQuery({
    queryKey: ["screen-analysis-config", orgId],
    queryFn: async () => {
      const { data } = await supabase
        .from("settings")
        .select("value")
        .eq("organization_id", orgId)
        .eq("key", "screen_analysis_config")
        .maybeSingle();
      const v = (data?.value ?? {}) as any;
      return {
        enabled: v.enabled ?? false,
        interval_seconds: Number(v.interval_seconds) || 8,
        max_frames_per_call: Number(v.max_frames_per_call) || 50,
        auto_activate_on_screenshare: v.auto_activate_on_screenshare ?? false,
      };
    },
  });
  const [state, setState] = useState<any>(null);
  useEffect(() => { if (cfg) setState(cfg); }, [cfg]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("settings")
        .upsert(
          { organization_id: orgId, key: "screen_analysis_config", value: state },
          { onConflict: "organization_id,key" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Bildschirm-Analyse-Einstellungen gespeichert");
      qc.invalidateQueries({ queryKey: ["screen-analysis-config", orgId] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (!state) return null;
  const estCostMonth = (0.0077 * state.max_frames_per_call * 100).toFixed(2);

  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex items-center gap-2">
        <div className="text-xs font-medium uppercase text-muted-foreground">Bildschirm-Analyse (Beta)</div>
        <Badge variant="outline" className="text-[10px]">Videocalls</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Während der Bildschirmfreigabe macht die KI periodisch Screenshots, erkennt Inhalte (Preistabelle, Dokument, Konkurrenzangebot, Schuldenaufstellung …) und gibt passende Coaching-Hinweise nur dem Berater. Der Rep muss die Analyse manuell starten — kein automatischer Zugriff.
      </p>
      <div className="flex items-center gap-3">
        <Switch checked={!!state.enabled} onCheckedChange={(v) => setState({ ...state, enabled: v })} />
        <span className="text-sm">Funktion aktivieren</span>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <Label>Analyse-Intervall (Sekunden)</Label>
          <Input
            type="number"
            min={3}
            max={60}
            value={state.interval_seconds}
            onChange={(e) => setState({ ...state, interval_seconds: Math.max(3, Number(e.target.value) || 8) })}
          />
        </div>
        <div>
          <Label>Max. Frames pro Call</Label>
          <Input
            type="number"
            min={1}
            max={200}
            value={state.max_frames_per_call}
            onChange={(e) => setState({ ...state, max_frames_per_call: Math.max(1, Number(e.target.value) || 50) })}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Geschätzte Kosten ~€{estCostMonth}/Monat bei 100 Calls × {state.max_frames_per_call} Frames.
          </p>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox
          checked={!!state.auto_activate_on_screenshare}
          onCheckedChange={(v) => setState({ ...state, auto_activate_on_screenshare: v === true })}
        />
        <span>Automatisch aktivieren wenn Bildschirmfreigabe gestartet wird (Beta)</span>
      </label>
      <div className="rounded border bg-muted/30 p-3 text-[11px] text-muted-foreground">
        <strong className="text-foreground">Datenschutz-Hinweis:</strong> Screenshots werden NUR zur Live-Analyse an die KI gesendet und NICHT gespeichert oder persistent verarbeitet. Das Modell ist angewiesen, keine personenbezogenen Daten aus analysierten Screenshots wiederzugeben.
      </div>
      <div className="flex justify-end">
        <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? "Speichere…" : "Einstellungen sichern"}
        </Button>
      </div>
    </section>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Anbieter-Fähigkeiten — zeigt klar an, welche Features welcher Provider kann
// (insbesondere Live Coach, der einen Live-Audio-Stream braucht).
// ────────────────────────────────────────────────────────────────────────────
function ProviderCapabilitiesCard({
  activeProvider,
  onSelectProvider,
}: {
  activeProvider: string;
  onSelectProvider: (p: string) => void;
}) {
  const { data: catalog, isLoading } = useProviderCapsCatalog();

  return (
    <Card className="p-5 space-y-4 max-w-3xl">
      <div>
        <h3 className="font-serif text-lg flex items-center gap-2">
          <Phone className="h-4 w-4 text-primary" /> Aktiver Telefonie-Anbieter
        </h3>
        <p className="text-xs text-muted-foreground mt-1">
          Der Anbieter bestimmt, welche Anruf-Features verfügbar sind. <strong>Live Coach</strong>{" "}
          (Echtzeit-Transkription &amp; Coaching während des Gesprächs) braucht einen
          Live-Audio-Stream — den liefern nur Twilio und Telnyx.
        </p>
      </div>
      {isLoading && <div className="text-xs text-muted-foreground">Lade Anbieter …</div>}
      <div className="divide-y rounded-md border">
        {(catalog ?? []).map((c) => {
          const isActive = c.provider === activeProvider;
          return (
            <div
              key={c.provider}
              className={`p-3 flex items-start gap-3 ${isActive ? "bg-primary/5" : ""}`}
            >
              <button
                type="button"
                onClick={() => onSelectProvider(c.provider)}
                className={`mt-0.5 h-4 w-4 rounded-full border-2 shrink-0 ${
                  isActive ? "border-primary bg-primary" : "border-muted-foreground/40"
                }`}
                aria-label={`${c.label} auswählen`}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm">{c.label}</span>
                  {isActive && (
                    <Badge variant="default" className="h-5 text-[10px]">Aktiv</Badge>
                  )}
                  {c.live_audio ? (
                    <Badge variant="outline" className="h-5 text-[10px] border-emerald-500/50 text-emerald-700 dark:text-emerald-400">
                      Live Coach ✓
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="h-5 text-[10px] border-amber-500/50 text-amber-700 dark:text-amber-400">
                      Nur Post-Call
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground flex-wrap">
                  <CapPill ok={c.live_audio} label="Live-Audio" />
                  <CapPill ok={c.call_recording} label="Aufzeichnung" />
                  <CapPill ok={c.call_metadata} label="Metadaten" />
                  <CapPill ok={c.sms} label="SMS" />
                </div>
                {c.setup_notes && (
                  <p className="text-[11px] text-muted-foreground mt-1.5">{c.setup_notes}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function CapPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {ok ? (
        <Check className="h-3 w-3 text-emerald-600" />
      ) : (
        <X className="h-3 w-3 text-muted-foreground/60" />
      )}
      <span className={ok ? "" : "text-muted-foreground/60"}>{label}</span>
    </span>
  );
}
