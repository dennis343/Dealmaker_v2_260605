import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  Smartphone,
  Trash2,
  QrCode,
  Copy,
  AlertCircle,
  RotateCcw,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
} from "lucide-react";
import {
  listDevices,
  createPairingToken,
  getPairingStatus,
  revokeDevice,
} from "@/lib/devices.functions";
import type { PairedDevice } from "@/lib/devices.types";

const MAX_DEVICES = 3;

type IssuedPairing = {
  sessionId: string;
  token: string;
  manualCode: string;
  expiresAt: string;
  pairUrl: string;
  qrDataUrl: string | null;
};

export function DeviceManager({ targetUserId }: { targetUserId?: string }) {
  const qc = useQueryClient();
  const list = useServerFn(listDevices);
  const createTok = useServerFn(createPairingToken);
  const getStatus = useServerFn(getPairingStatus);
  const revoke = useServerFn(revokeDevice);

  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState("");
  const [issued, setIssued] = useState<IssuedPairing | null>(null);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [pairingDone, setPairingDone] = useState(false);

  const queryKey = useMemo(() => ["paired-devices", targetUserId ?? "self"], [targetUserId]);
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => list({ data: { userId: targetUserId } }),
    refetchInterval: 10_000,
  });

  const normalizeIssuedToken = (result: any) => {
    const payload = result?.data ?? result;
    const token = payload?.pairing_token;
    const sessionId = payload?.pairing_session_id;
    const manualCode = payload?.manual_code;
    const expiresAt = payload?.expires_at;

    if (typeof token !== "string" || token.trim().length === 0 || token === "undefined") {
      throw new Error("Der Kopplungscode konnte nicht erzeugt werden.");
    }
    if (typeof sessionId !== "string" || sessionId.trim().length === 0) {
      throw new Error("Die Pairing-Session konnte nicht erzeugt werden.");
    }
    if (typeof manualCode !== "string" || manualCode.trim().length === 0) {
      throw new Error("Der manuelle Kopplungscode fehlt.");
    }
    if (typeof expiresAt !== "string" || expiresAt.trim().length === 0) {
      throw new Error("Die Gültigkeit des Kopplungscodes fehlt.");
    }

    return { token, sessionId, manualCode, expiresAt };
  };

  const friendlyError = (raw: any): string => {
    const msg = String(raw?.message ?? raw ?? "").trim();
    const status = raw?.status ?? raw?.response?.status;
    if (status === 401 || /unauthor|sitzung/i.test(msg)) {
      return "Sitzung abgelaufen. Bitte erneut anmelden und es noch einmal versuchen.";
    }
    // Echte Server-Meldung bevorzugt anzeigen, sonst neutralen Fallback
    if (msg && msg !== "undefined" && msg !== "null") return msg;
    return "Der Kopplungscode konnte nicht erzeugt werden. Bitte erneut versuchen oder Administrator kontaktieren.";
  };

  const issueM = useMutation({
    mutationFn: async () => {
      try {
        return await createTok({
          data: { userId: targetUserId, deviceNameHint: hint.trim() || undefined },
        });
      } catch (err: any) {
        if (err instanceof Response) {
          const text = await err.text().catch(() => "");
          const out: any = new Error(text || `HTTP ${err.status}`);
          out.status = err.status;
          throw out;
        }
        // TanStack Start verpackt thrown Response oft als Error mit JSON-Body
        const m = String(err?.message ?? "");
        const jsonMatch = m.match(/\{[\s\S]*\}$/);
        if (jsonMatch) {
          try {
            const body = JSON.parse(jsonMatch[0]);
            const inner = body?.error?.message ?? body?.message;
            if (inner) {
              const out: any = new Error(String(inner));
              out.status = err?.status ?? body?.status;
              throw out;
            }
          } catch {
            /* ignore */
          }
        }
        throw err;
      }
    },
    onSuccess: async (res) => {
      setIssueError(null);
      setPairingDone(false);
      try {
        const issuedToken = normalizeIssuedToken(res);
        const url = `${window.location.origin}/mobile/pair?token=${encodeURIComponent(issuedToken.token)}`;
        let qr: string | null = null;
        try {
          qr = await QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 1, width: 320 });
        } catch (qrError) {
          console.error("pairing qr render failed:", qrError);
          toast.warning("QR-Code konnte nicht gerendert werden. Der manuelle Code bleibt nutzbar.");
        }
        setIssued({
          sessionId: issuedToken.sessionId,
          token: issuedToken.token,
          manualCode: issuedToken.manualCode,
          expiresAt: issuedToken.expiresAt,
          pairUrl: url,
          qrDataUrl: qr,
        });
      } catch (e: any) {
        console.error("create-device-pairing-session response invalid:", e);
        const message = e?.message ?? "Antwort vom Server war unvollständig.";
        setIssued(null);
        setIssueError(message);
        toast.error(message);
      }
    },
    onError: (e: any) => {
      console.error("create-device-pairing-session failed:", e);
      const message = friendlyError(e);
      setIssued(null);
      setIssueError(message);
      toast.error(message);
    },
  });

  const statusQ = useQuery({
    queryKey: ["device-pairing-status", issued?.sessionId],
    queryFn: () => getStatus({ data: { sessionId: issued!.sessionId } }),
    enabled: !!issued && open && !pairingDone,
    refetchInterval: (q) => {
      const status = (q.state.data as any)?.status;
      return status === "pending" ? 2_000 : false;
    },
  });

  useEffect(() => {
    const status = statusQ.data?.status;
    if (!status || !issued) return;
    if (status === "completed") {
      setPairingDone(true);
      toast.success("Gerät erfolgreich gekoppelt");
      qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: ["members"] });
      window.setTimeout(() => setOpen(false), 900);
    }
    if (status === "expired") {
      setIssueError("Code abgelaufen. Bitte einen neuen Code erzeugen.");
    }
  }, [issued, qc, queryKey, statusQ.data?.status]);

  const deviceActionM = useMutation({
    mutationFn: async ({
      id,
      action,
    }: {
      id: string;
      action: "activate" | "deactivate" | "remove";
    }) => revoke({ data: { deviceId: id, action } }),
    onSuccess: (res: any) => {
      const status = res?.status ?? res?.data?.status;
      toast.success(
        status === "active"
          ? "Gerät aktiviert"
          : status === "revoked"
            ? "Gerät entfernt"
            : "Gerät deaktiviert",
      );
      qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Geräteaktion fehlgeschlagen"),
  });

  const devices = (data?.devices ?? []) as PairedDevice[];
  const activeCount = devices.filter((d) => d.status === "active").length;
  const canAdd = activeCount < MAX_DEVICES;
  const status = statusQ.data?.status;

  useEffect(() => {
    if (!open) {
      setIssued(null);
      setHint("");
      setIssueError(null);
      setPairingDone(false);
      issueM.reset();
    }
  }, [open]);

  const copy = async (value: string, label: string) => {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} kopiert`);
  };

  const statusBadge = (deviceStatus: PairedDevice["status"]) => {
    if (deviceStatus === "active") return <Badge>Aktiv</Badge>;
    if (deviceStatus === "inactive") return <Badge variant="secondary">Inaktiv</Badge>;
    return <Badge variant="outline">Entfernt</Badge>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg">Gekoppelte Geräte</h2>
          <p className="text-xs text-muted-foreground">
            {activeCount} / {MAX_DEVICES} aktiv
          </p>
        </div>
        <Button
          onClick={() => {
            setOpen(true);
            issueM.reset();
          }}
          disabled={!canAdd}
          className="w-full sm:w-auto"
        >
          <QrCode className="h-4 w-4 mr-2" /> Gerät hinzufügen
        </Button>
      </div>

      <Card className="p-4 bg-muted/30 border-dashed">
        <div className="flex items-start gap-3">
          <Smartphone className="h-5 w-5 text-primary mt-0.5 shrink-0" />
          <div className="space-y-2 text-sm">
            <div className="font-medium">So verbindest du dein iPhone (oder Android)</div>
            <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
              <li>Tippe oben rechts auf <span className="font-medium text-foreground">„Gerät hinzufügen"</span> – ein QR-Code erscheint.</li>
              <li>Öffne auf dem iPhone die <span className="font-medium text-foreground">Kamera-App</span> und richte sie auf den QR-Code, bis ein Banner erscheint.</li>
              <li>Tippe das Banner an – Safari öffnet die Kopplungsseite. Drücke dort <span className="font-medium text-foreground">„Dieses Gerät koppeln"</span>.</li>
              <li>Erlaube <span className="font-medium text-foreground">Mitteilungen</span>, damit du Anrufe und Aufgaben auch unterwegs bekommst.</li>
              <li>Optional: Tippe in Safari auf <span className="font-medium text-foreground">Teilen → „Zum Home-Bildschirm"</span>, um die App wie eine native App zu starten.</li>
            </ol>
            <div className="text-xs text-muted-foreground">
              Kein QR-Scan möglich? Kopiere stattdessen den <span className="font-medium text-foreground">Pairing-Link</span> aus dem Dialog und sende ihn z. B. per iMessage an dich selbst.
            </div>
          </div>
        </div>
      </Card>

      <Card className="divide-y">
        {isLoading ? (
          <div className="p-6 text-sm text-muted-foreground">Wird geladen …</div>
        ) : devices.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">Noch keine Geräte gekoppelt.</div>
        ) : (
          devices.map((d) => (
            <div key={d.id} className="flex items-start sm:items-center gap-3 p-3 sm:p-4">
              <Smartphone className="h-5 w-5 text-muted-foreground shrink-0 mt-1 sm:mt-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="font-medium truncate">
                    {d.device_name ?? d.device_label ?? "Unbenanntes Gerät"}
                  </div>
                  {statusBadge(d.status)}
                </div>
                <div className="text-xs text-muted-foreground break-words">
                  {d.user_email ? `${d.user_email} · ` : ""}
                  {d.platform ?? "Unbekannte Plattform"}
                  {d.notification_permission_status
                    ? ` · Push: ${d.notification_permission_status}`
                    : ""}
                  {d.last_seen_at
                    ? ` · zuletzt aktiv ${new Date(d.last_seen_at).toLocaleString("de-DE")}`
                    : " · noch nicht verbunden"}
                  {d.paired_at
                    ? ` · gekoppelt ${new Date(d.paired_at).toLocaleDateString("de-DE")}`
                    : ""}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {d.status === "active" ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Deaktivieren"
                    onClick={() => deviceActionM.mutate({ id: d.id, action: "deactivate" })}
                  >
                    <PauseCircle className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Aktivieren"
                    onClick={() => deviceActionM.mutate({ id: d.id, action: "activate" })}
                  >
                    <PlayCircle className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  title="Entfernen"
                  onClick={() => deviceActionM.mutate({ id: d.id, action: "remove" })}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md w-[calc(100%-1.5rem)] sm:w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Gerät koppeln</DialogTitle>
            <DialogDescription>
              Öffne die Mobile App und scanne diesen Code. Alternativ kannst du die technische
              Pairing-Seite öffnen.
            </DialogDescription>
          </DialogHeader>

          {!issued ? (
            <div className="space-y-3">
              {issueError && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Kopplungscode fehlgeschlagen</AlertTitle>
                  <AlertDescription>{issueError}</AlertDescription>
                </Alert>
              )}
              <div>
                <Label htmlFor="hint">Bezeichnung (optional)</Label>
                <Input
                  id="hint"
                  value={hint}
                  onChange={(e) => setHint(e.target.value)}
                  placeholder="z. B. iPhone Dennis"
                  maxLength={100}
                />
              </div>
              <DialogFooter className="flex-col-reverse sm:flex-row gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => setOpen(false)} className="w-full sm:w-auto">
                  Abbrechen
                </Button>
                <Button
                  onClick={() => {
                    setIssueError(null);
                    issueM.mutate();
                  }}
                  disabled={issueM.isPending}
                  className="w-full sm:w-auto"
                >
                  {issueM.isPending ? "Erzeuge …" : "QR-Code erzeugen"}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              {status === "completed" || pairingDone ? (
                <Alert>
                  <CheckCircle2 className="h-4 w-4" />
                  <AlertTitle>Gerät erfolgreich gekoppelt</AlertTitle>
                  <AlertDescription>Die Geräteliste wird aktualisiert.</AlertDescription>
                </Alert>
              ) : issueError ? (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Kopplung nicht aktiv</AlertTitle>
                  <AlertDescription>{issueError}</AlertDescription>
                </Alert>
              ) : (
                <Alert>
                  <QrCode className="h-4 w-4" />
                  <AlertTitle>Warte auf Kopplung</AlertTitle>
                  <AlertDescription>Der Status wird automatisch geprüft.</AlertDescription>
                </Alert>
              )}

              {issued.qrDataUrl ? (
                <img
                  src={issued.qrDataUrl}
                  alt="Pairing QR-Code"
                  className="mx-auto rounded-md border w-full max-w-[260px] h-auto"
                />
              ) : (
                <div className="rounded-md border p-6 text-center text-sm text-muted-foreground">
                  QR-Code nicht verfügbar. Nutze den manuellen Code oder Link.
                </div>
              )}

              <div className="rounded-md border bg-muted/30 p-3 text-center">
                <div className="text-xs text-muted-foreground">Manueller Pairing-Code</div>
                <div className="font-mono text-xl sm:text-2xl tracking-widest break-all">{issued.manualCode}</div>
              </div>

              <p className="text-xs text-muted-foreground text-center">
                Gültig bis {new Date(issued.expiresAt).toLocaleTimeString("de-DE")}
              </p>

              <div className="flex items-center gap-2">
                <Input readOnly value={issued.pairUrl} className="text-xs min-w-0 flex-1" />
                <Button variant="outline" size="icon" onClick={() => copy(issued.pairUrl, "Link")} className="shrink-0">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>

              <DialogFooter className="flex-col-reverse sm:flex-row gap-2 sm:gap-0">
                <Button variant="outline" onClick={() => setOpen(false)} className="w-full sm:w-auto">
                  Abbrechen
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => issueM.mutate()}
                  disabled={issueM.isPending}
                  className="w-full sm:w-auto"
                >
                  <RotateCcw className="h-4 w-4 mr-2" /> Code neu erzeugen
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
