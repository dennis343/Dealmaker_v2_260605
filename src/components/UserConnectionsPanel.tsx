import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Mail, Phone, Info, CheckCircle2, XCircle, Loader2, Plug, RefreshCw, AlertCircle } from "lucide-react";
import { getGoogleOAuthUrl, disconnectGoogleOAuth } from "@/lib/google-oauth.functions";
import { saveMailCredentials } from "@/lib/mail-credentials.functions";
import { MyCalendlyCard } from "@/components/MyCalendlyCard";
import { MyGoogleCalendarCard } from "@/components/MyGoogleCalendarCard";

type Row = {
  id?: string;
  email_provider: "microsoft365" | "google" | "imap" | "other" | "";
  email_address: string;
  email_display_name: string;
  email_imap_host: string;
  email_imap_port: number | "";
  email_smtp_host: string;
  email_smtp_port: number | "";
  email_status: string;
  telephony_extension: string;
  telephony_caller_id: string;
  telephony_status: string;
  google_oauth_email?: string | null;
  last_test_at?: string | null;
  last_test_imap_ok?: boolean | null;
  last_test_smtp_ok?: boolean | null;
  last_test_imap_message?: string | null;
  last_test_smtp_message?: string | null;
  last_sync_at?: string | null;
  last_sync_status?: string | null;
  last_sync_error?: string | null;
  last_sync_processed?: number | null;
  last_sync_matched?: number | null;
};

const EMPTY: Row = {
  email_provider: "",
  email_address: "",
  email_display_name: "",
  email_imap_host: "",
  email_imap_port: "",
  email_smtp_host: "",
  email_smtp_port: "",
  email_status: "not_configured",
  telephony_extension: "",
  telephony_caller_id: "",
  telephony_status: "not_configured",
};

export function UserConnectionsPanel() {
  const { user, membership, hasPermission } = useAuth();
  const orgId = membership?.organization_id;
  const canConnect = hasPermission("connect_personal_integrations") || hasPermission("manage_system_settings");
  const qc = useQueryClient();
  const [row, setRow] = useState<Row>(EMPTY);
  const [imapPassword, setImapPassword] = useState("");
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as Record<string, string | undefined>;
  const startGoogle = useServerFn(getGoogleOAuthUrl);
  const disconnectGoogle = useServerFn(disconnectGoogleOAuth);
  const saveCreds = useServerFn(saveMailCredentials);

  const { data, isLoading } = useQuery({
    queryKey: ["user-connections", user?.id, orgId],
    enabled: !!user?.id && !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_connections")
        .select("*")
        .eq("user_id", user!.id)
        .eq("organization_id", orgId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (data) {
      setRow({
        id: data.id,
        email_provider: (data.email_provider as Row["email_provider"]) ?? "",
        email_address: data.email_address ?? "",
        email_display_name: data.email_display_name ?? "",
        email_imap_host: data.email_imap_host ?? "",
        email_imap_port: data.email_imap_port ?? "",
        email_smtp_host: data.email_smtp_host ?? "",
        email_smtp_port: data.email_smtp_port ?? "",
        email_status: data.email_status ?? "not_configured",
        telephony_extension: data.telephony_extension ?? "",
        telephony_caller_id: data.telephony_caller_id ?? "",
        telephony_status: data.telephony_status ?? "not_configured",
        google_oauth_email: data.google_oauth_email,
        last_test_at: data.last_test_at,
        last_test_imap_ok: data.last_test_imap_ok,
        last_test_smtp_ok: data.last_test_smtp_ok,
        last_test_imap_message: data.last_test_imap_message,
        last_test_smtp_message: data.last_test_smtp_message,
        last_sync_at: (data as { last_sync_at?: string | null }).last_sync_at,
        last_sync_status: (data as { last_sync_status?: string | null }).last_sync_status,
        last_sync_error: (data as { last_sync_error?: string | null }).last_sync_error,
        last_sync_processed: (data as { last_sync_processed?: number | null }).last_sync_processed,
        last_sync_matched: (data as { last_sync_matched?: number | null }).last_sync_matched,
      });
    }
  }, [data]);

  // Toast on OAuth callback redirect
  useEffect(() => {
    if (search.google_connected === "1") {
      toast.success("Google-Konto verbunden");
      navigate({ to: "/profile", search: { tab: "verbindungen" }, replace: true });
    } else if (search.google_error) {
      toast.error(`Google OAuth fehlgeschlagen: ${search.google_error}`);
      navigate({ to: "/profile", search: { tab: "verbindungen" }, replace: true });
    }
  }, [search.google_connected, search.google_error, navigate]);

  const saveM = useMutation({
    mutationFn: async () => {
      if (!user?.id || !orgId) throw new Error("Keine Sitzung");
      // 1) Non-secret fields: user can write directly via RLS-protected upsert.
      const payload = {
        user_id: user.id,
        organization_id: orgId,
        email_provider: row.email_provider || null,
        email_address: row.email_address || null,
        email_display_name: row.email_display_name || null,
        email_imap_host: row.email_imap_host || null,
        email_imap_port: row.email_imap_port === "" ? null : Number(row.email_imap_port),
        email_smtp_host: row.email_smtp_host || null,
        email_smtp_port: row.email_smtp_port === "" ? null : Number(row.email_smtp_port),
        smtp_username: smtpUsername || null,
        email_status:
          row.email_provider === "google" && row.google_oauth_email
            ? "connected"
            : row.email_address
              ? "pending"
              : "not_configured",
        telephony_extension: row.telephony_extension || null,
        telephony_caller_id: row.telephony_caller_id || null,
        telephony_status: row.telephony_extension ? "configured" : "not_configured",
      };
      const { error } = await supabase
        .from("user_connections")
        .upsert(payload, { onConflict: "user_id,organization_id" });
      if (error) throw error;
      // 2) Passwords: encrypted server-side before persisting.
      if (imapPassword || smtpPassword) {
        await saveCreds({
          data: {
            ...(imapPassword ? { imap_password: imapPassword } : {}),
            ...(smtpPassword ? { smtp_password: smtpPassword } : {}),
          },
        });
      }
    },
    onSuccess: () => {
      toast.success("Verbindungen gespeichert");
      setImapPassword("");
      setSmtpPassword("");
      qc.invalidateQueries({ queryKey: ["user-connections"] });
    },
    onError: (e: Error) => toast.error(e?.message ?? "Speichern fehlgeschlagen"),
  });

  const syncM = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("sync-mailbox", { body: {} });
      if (error) {
        // supabase.functions.invoke wirft bei Non-2xx ohne lesbaren Body —
        // wir holen die echte Fehlerursache aus error.context.response.
        let detail: string | null = null;
        try {
          const ctx: any = (error as any).context;
          if (ctx?.response && typeof ctx.response.clone === "function") {
            const body = await ctx.response.clone().json().catch(() => null);
            detail = body?.error ?? null;
          }
        } catch { /* ignore */ }
        const map: Record<string, string> = {
          imap_not_configured: "IMAP-Server oder E-Mail-Adresse fehlt. Bitte zuerst Verbindungsdaten speichern.",
          imap_password_missing: "IMAP-Passwort fehlt oder konnte nicht entschlüsselt werden. Bitte Passwort erneut eingeben und speichern.",
          no_active_org: "Keine aktive Organisation für diesen Nutzer gefunden.",
          unauthorized: "Sitzung abgelaufen. Bitte erneut anmelden.",
        };
        throw new Error(detail ? (map[detail] ?? `Mailserver-Fehler: ${detail}`) : (error.message || "Sync fehlgeschlagen"));
      }
      return data as { ok: boolean; processed: number; matched: number; error?: string };
    },
    onSuccess: (res) => {
      if (res.ok) toast.success(`Sync abgeschlossen: ${res.processed} Mails geprüft, ${res.matched} zugeordnet`);
      else toast.error(`Sync mit Fehler: ${res.error ?? "unbekannt"}`);
      qc.invalidateQueries({ queryKey: ["user-connections"] });
      qc.invalidateQueries({ queryKey: ["email-sync-runs"] });
      qc.invalidateQueries({ queryKey: ["email-messages"] });
    },
    onError: (e: Error) => toast.error(e?.message ?? "Sync fehlgeschlagen"),
  });

  const runsQ = useQuery({
    queryKey: ["email-sync-runs", user?.id, orgId],
    enabled: !!user?.id && !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("email_sync_runs")
        .select("id, started_at, finished_at, status, processed_count, matched_count, error_message")
        .eq("user_id", user!.id)
        .order("started_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data ?? [];
    },
  });

  const messagesQ = useQuery({
    queryKey: ["email-messages", user?.id, orgId],
    enabled: !!user?.id && !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("email_messages")
        .select("id, from_email, from_name, subject, received_at, matched, matched_deal_id")
        .eq("user_id", user!.id)
        .order("received_at", { ascending: false, nullsFirst: false })
        .limit(8);
      if (error) throw error;
      return data ?? [];
    },
  });

  const connectGoogleM = useMutation({
    mutationFn: async () => {
      const { url } = await startGoogle();
      window.location.href = url;
    },
    onError: (e: Error) => toast.error(e?.message ?? "Google-Verbindung konnte nicht gestartet werden"),
  });

  const disconnectGoogleM = useMutation({
    mutationFn: async () => disconnectGoogle(),
    onSuccess: () => {
      toast.success("Google-Konto getrennt");
      qc.invalidateQueries({ queryKey: ["user-connections"] });
    },
  });

  const testM = useMutation({
    mutationFn: async () => {
      const imapPart = row.email_imap_host
        ? {
            host: row.email_imap_host,
            port: Number(row.email_imap_port) || 993,
            username: row.email_address || undefined,
            password: imapPassword || undefined,
            tls: true,
          }
        : undefined;
      const smtpPart = row.email_smtp_host
        ? {
            host: row.email_smtp_host,
            port: Number(row.email_smtp_port) || 587,
            username: smtpUsername || row.email_address || undefined,
            password: smtpPassword || undefined,
            starttls: true,
          }
        : undefined;
      if (!imapPart && !smtpPart) throw new Error("Bitte zuerst IMAP- und/oder SMTP-Daten eintragen.");
      const { data, error } = await supabase.functions.invoke("test-mail-connection", {
        body: { imap: imapPart, smtp: smtpPart },
      });
      if (error) throw error;
      return data as { imap?: { ok: boolean; message: string }; smtp?: { ok: boolean; message: string } };
    },
    onSuccess: (res) => {
      const imapOk = res.imap?.ok ?? true;
      const smtpOk = res.smtp?.ok ?? true;
      if (imapOk && smtpOk) toast.success("Verbindung erfolgreich");
      else toast.error("Verbindungstest mit Fehlern – Details unten");
      qc.invalidateQueries({ queryKey: ["user-connections"] });
    },
    onError: (e: Error) => toast.error(e?.message ?? "Test fehlgeschlagen"),
  });

  const statusBadge = (s: string) => {
    if (s === "connected" || s === "configured") return <Badge>Aktiv</Badge>;
    if (s === "pending") return <Badge variant="secondary">Wartet auf Bestätigung</Badge>;
    if (s === "error") return <Badge variant="destructive">Fehler</Badge>;
    return <Badge variant="outline">Nicht konfiguriert</Badge>;
  };

  if (isLoading) {
    return <Card className="p-5 text-sm text-muted-foreground">Wird geladen …</Card>;
  }

  if (!canConnect) {
    return (
      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>Persönliche Verbindungen sind deaktiviert</AlertTitle>
        <AlertDescription>
          Deine Admin hat das Verbinden persönlicher Konten (E-Mail, Kalender, Calendly) für deine Rolle nicht freigeschaltet.
          Bitte wende dich an deine Administration, wenn du diese Funktion benötigst.
        </AlertDescription>
      </Alert>
    );
  }

  const isGoogleConnected = !!row.google_oauth_email;

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-muted-foreground" />
            <h2 className="font-medium">E-Mail-Postfach</h2>
          </div>
          {statusBadge(row.email_status)}
        </div>

        {/* Google OAuth Block */}
        <div className="rounded-md border p-4 space-y-3 bg-muted/30">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <div className="font-medium text-sm">Google Workspace / Gmail</div>
              <div className="text-xs text-muted-foreground">
                {isGoogleConnected
                  ? `Verbunden als ${row.google_oauth_email}`
                  : "Mit deinem Google-Konto verbinden, um Mails zu lesen und zu senden."}
              </div>
            </div>
            {isGoogleConnected ? (
              <Button variant="outline" size="sm" onClick={() => disconnectGoogleM.mutate()} disabled={disconnectGoogleM.isPending}>
                Trennen
              </Button>
            ) : (
              <Button size="sm" onClick={() => connectGoogleM.mutate()} disabled={connectGoogleM.isPending}>
                {connectGoogleM.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
                Mit Google verbinden
              </Button>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <Label>Anbieter (für IMAP/SMTP)</Label>
            <Select
              value={row.email_provider || undefined}
              onValueChange={(v) => setRow((r) => ({ ...r, email_provider: v as Row["email_provider"] }))}
            >
              <SelectTrigger><SelectValue placeholder="Anbieter wählen" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="microsoft365">Microsoft 365 / Outlook</SelectItem>
                <SelectItem value="google">Google (über IMAP)</SelectItem>
                <SelectItem value="imap">IMAP / SMTP</SelectItem>
                <SelectItem value="other">Anderer Anbieter</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>E-Mail-Adresse</Label>
            <Input
              type="email"
              value={row.email_address}
              onChange={(e) => setRow((r) => ({ ...r, email_address: e.target.value }))}
              placeholder="dein.name@firma.de"
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Anzeigename (optional)</Label>
            <Input
              value={row.email_display_name}
              onChange={(e) => setRow((r) => ({ ...r, email_display_name: e.target.value }))}
              placeholder="Dennis Beispiel"
            />
          </div>

          {(row.email_provider === "imap" || row.email_provider === "microsoft365" || row.email_provider === "other") && (
            <>
              <div>
                <Label>IMAP Host</Label>
                <Input
                  value={row.email_imap_host}
                  onChange={(e) => setRow((r) => ({ ...r, email_imap_host: e.target.value }))}
                  placeholder="imap.firma.de"
                />
              </div>
              <div>
                <Label>IMAP Port</Label>
                <Input
                  type="number"
                  value={row.email_imap_port}
                  onChange={(e) => setRow((r) => ({ ...r, email_imap_port: e.target.value === "" ? "" : Number(e.target.value) }))}
                  placeholder="993"
                />
              </div>
              <div className="sm:col-span-2">
                <Label>IMAP-Passwort (nur eingeben, wenn neu/ändern)</Label>
                <Input type="password" value={imapPassword} onChange={(e) => setImapPassword(e.target.value)} placeholder="••••••••" />
              </div>
              <div>
                <Label>SMTP Host</Label>
                <Input
                  value={row.email_smtp_host}
                  onChange={(e) => setRow((r) => ({ ...r, email_smtp_host: e.target.value }))}
                  placeholder="smtp.firma.de"
                />
              </div>
              <div>
                <Label>SMTP Port</Label>
                <Input
                  type="number"
                  value={row.email_smtp_port}
                  onChange={(e) => setRow((r) => ({ ...r, email_smtp_port: e.target.value === "" ? "" : Number(e.target.value) }))}
                  placeholder="587"
                />
              </div>
              <div>
                <Label>SMTP Username (falls abweichend)</Label>
                <Input value={smtpUsername} onChange={(e) => setSmtpUsername(e.target.value)} placeholder="optional" />
              </div>
              <div>
                <Label>SMTP-Passwort (nur eingeben, wenn neu/ändern)</Label>
                <Input type="password" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} placeholder="••••••••" />
              </div>
            </>
          )}
        </div>

        {/* Test Button + Results */}
        <div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t">
          <Button variant="outline" size="sm" onClick={() => testM.mutate()} disabled={testM.isPending}>
            {testM.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
            Verbindung testen
          </Button>
          {row.last_test_at && (
            <div className="text-xs text-muted-foreground">
              Letzter Test: {new Date(row.last_test_at).toLocaleString("de-DE")}
            </div>
          )}
        </div>
        {(row.last_test_imap_message || row.last_test_smtp_message) && (
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            {row.last_test_imap_message && (
              <div className="rounded-md border p-3 flex items-start gap-2">
                {row.last_test_imap_ok ? (
                  <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5" />
                ) : (
                  <XCircle className="h-4 w-4 text-destructive mt-0.5" />
                )}
                <div>
                  <div className="font-medium text-xs">IMAP</div>
                  <div className="text-xs text-muted-foreground">{row.last_test_imap_message}</div>
                </div>
              </div>
            )}
            {row.last_test_smtp_message && (
              <div className="rounded-md border p-3 flex items-start gap-2">
                {row.last_test_smtp_ok ? (
                  <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5" />
                ) : (
                  <XCircle className="h-4 w-4 text-destructive mt-0.5" />
                )}
                <div>
                  <div className="font-medium text-xs">SMTP</div>
                  <div className="text-xs text-muted-foreground">{row.last_test_smtp_message}</div>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Phone className="h-5 w-5 text-muted-foreground" />
            <h2 className="font-medium">Telefonie-Durchwahl</h2>
          </div>
          {statusBadge(row.telephony_status)}
        </div>
        <p className="text-sm text-muted-foreground">
          Deine persönliche Durchwahl wird vom Click-to-Dial und der Anruf-Zuordnung verwendet.
          Bei Placetel wird sie als <span className="font-medium text-foreground">SIP-UID</span> beim
          Anruf-Start mitgesendet – ist hier nichts hinterlegt, fällt das System auf die Org-Standard-SIP-UID
          aus der Admin-Telefonie zurück. Die Telefonanlage selbst wird vom Administrator unter Telefonie eingerichtet.
        </p>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <Label>Durchwahl / SIP-UID</Label>
            <Input
              value={row.telephony_extension}
              onChange={(e) => setRow((r) => ({ ...r, telephony_extension: e.target.value }))}
              placeholder="z. B. 42 oder dennis@firma.sip"
            />
          </div>
          <div>
            <Label>Caller-ID (optional)</Label>
            <Input
              value={row.telephony_caller_id}
              onChange={(e) => setRow((r) => ({ ...r, telephony_caller_id: e.target.value }))}
              placeholder="+49 30 1234567"
            />
          </div>
        </div>

        <div className="rounded-md border border-dashed bg-muted/30 p-4 text-sm space-y-2">
          <div className="flex items-center gap-2 font-medium">
            <Info className="h-4 w-4 text-primary" /> So verbindest du Placetel
          </div>
          <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
            <li>Logge dich im <span className="font-medium text-foreground">Placetel-Portal</span> ein und öffne <span className="font-medium text-foreground">Telefonanlage → Nutzer</span>.</li>
            <li>Suche dort deinen Eintrag und notiere die <span className="font-medium text-foreground">Durchwahl</span> (z. B. „42") sowie die zugehörige <span className="font-medium text-foreground">SIP-Adresse</span> (z. B. <code>dennis@firma.sip.placetel.de</code>).</li>
            <li>Trage die Durchwahl oben in das Feld <span className="font-medium text-foreground">„Durchwahl / SIP-User"</span> ein. Die Caller-ID ist die Rufnummer, die beim Angerufenen erscheint – meist deine Mobil- oder Büro-Nummer.</li>
            <li>Klick unten auf <span className="font-medium text-foreground">„Verbindungen speichern"</span>. Sobald deine Admin-Telefonie aktiv ist, funktioniert Click-to-Dial direkt aus jedem Lead.</li>
          </ol>
          <div className="text-xs text-muted-foreground">
            Du findest deine Daten nicht? Frag deine Admin – sie sieht alle Durchwahlen unter <span className="font-medium text-foreground">Admin → Telefonie</span>.
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5 text-muted-foreground" />
            <h2 className="font-medium">Postfach-Synchronisation</h2>
          </div>
          <Button size="sm" onClick={() => syncM.mutate()} disabled={syncM.isPending}>
            {syncM.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Postfach synchronisieren
          </Button>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Letzter Lauf</div>
            <div className="font-medium">
              {row.last_sync_at ? new Date(row.last_sync_at).toLocaleString("de-DE") : "—"}
            </div>
            <div className="mt-1">
              {row.last_sync_status === "success" && <Badge>Erfolg</Badge>}
              {row.last_sync_status === "error" && <Badge variant="destructive">Fehler</Badge>}
              {!row.last_sync_status && <Badge variant="outline">Noch nie</Badge>}
            </div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Mails geprüft</div>
            <div className="font-medium text-lg">{row.last_sync_processed ?? 0}</div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Leads zugeordnet</div>
            <div className="font-medium text-lg">{row.last_sync_matched ?? 0}</div>
          </div>
        </div>

        {row.last_sync_error && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 flex items-start gap-2 text-sm">
            <AlertCircle className="h-4 w-4 text-destructive mt-0.5" />
            <div>
              <div className="font-medium text-xs">Fehlermeldung</div>
              <div className="text-xs text-muted-foreground break-words">{row.last_sync_error}</div>
            </div>
          </div>
        )}

        <div>
          <div className="text-xs text-muted-foreground mb-2">Letzte Sync-Läufe</div>
          {(runsQ.data?.length ?? 0) === 0 ? (
            <div className="text-xs text-muted-foreground">Noch keine Läufe vorhanden.</div>
          ) : (
            <div className="grid gap-2">
              {runsQ.data!.map((r) => (
                <div key={r.id} className="rounded-md border p-3 flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium text-xs">
                      {new Date(r.started_at).toLocaleString("de-DE")}
                      {r.finished_at && ` · ${Math.max(0, Math.round((new Date(r.finished_at).getTime() - new Date(r.started_at).getTime()) / 1000))}s`}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {r.processed_count} geprüft · {r.matched_count} zugeordnet
                    </div>
                    {r.error_message && (
                      <div className="text-xs text-destructive mt-1 break-words">{r.error_message}</div>
                    )}
                  </div>
                  {r.status === "success" && <Badge>OK</Badge>}
                  {r.status === "error" && <Badge variant="destructive">Fehler</Badge>}
                  {r.status === "running" && <Badge variant="secondary">läuft</Badge>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="text-xs text-muted-foreground mb-2">Zuletzt eingegangene Mails</div>
          {(messagesQ.data?.length ?? 0) === 0 ? (
            <div className="text-xs text-muted-foreground">Noch keine Mails synchronisiert.</div>
          ) : (
            <div className="grid gap-2">
              {messagesQ.data!.map((m) => (
                <div key={m.id} className="rounded-md border p-3 text-sm">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">{m.subject || "(ohne Betreff)"}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {m.from_name ? `${m.from_name} <${m.from_email}>` : m.from_email}
                      </div>
                    </div>
                    {m.matched ? <Badge>Lead zugeordnet</Badge> : <Badge variant="outline">unzugeordnet</Badge>}
                  </div>
                  {m.received_at && (
                    <div className="text-xs text-muted-foreground mt-1">
                      {new Date(m.received_at).toLocaleString("de-DE")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      <MyGoogleCalendarCard />

      <MyCalendlyCard />

      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>Hinweise</AlertTitle>
        <AlertDescription>
          <ul className="list-disc pl-5 space-y-1 mt-2 text-sm">
            <li>IMAP/SMTP-Passwörter werden serverseitig mit AES-GCM verschlüsselt gespeichert.</li>
            <li>Der Sync ordnet eingehende Mails automatisch über die Absenderadresse (From) bestehenden Leads zu.</li>
            <li>Für Google OAuth müssen Client-ID + Secret in den Cloud-Secrets hinterlegt sein.</li>
          </ul>
        </AlertDescription>
      </Alert>

      <div className="flex justify-end">
        <Button onClick={() => saveM.mutate()} disabled={saveM.isPending}>
          {saveM.isPending ? "Speichere …" : "Verbindungen speichern"}
        </Button>
      </div>
    </div>
  );
}
