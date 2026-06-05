// Settings card: per-user notification preferences (auto-open inbound +
// Web Push). Shown in Profile → Konto & Sicherheit.
import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Bell, BellOff, PhoneIncoming, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import {
  getNotificationPrefs,
  updateNotificationPrefs,
} from "@/lib/notification-prefs.functions";
import { usePushSubscription } from "@/hooks/usePushSubscription";

export function NotificationPreferencesCard() {
  const qc = useQueryClient();
  const get = useServerFn(getNotificationPrefs);
  const upd = useServerFn(updateNotificationPrefs);

  const { data } = useQuery({
    queryKey: ["notification-prefs", "settings"],
    queryFn: () => get(),
    staleTime: 30_000,
  });

  const autoOpen = data?.autoOpenInbound ?? true;
  const pushEnabled = data?.pushEnabled ?? true;
  const { status, busy, subscribe, unsubscribe, refresh } = usePushSubscription(pushEnabled);
  useEffect(() => { void refresh(); }, [pushEnabled, refresh]);

  const mutate = useMutation({
    mutationFn: (patch: { autoOpenInbound?: boolean; pushEnabled?: boolean }) =>
      upd({ data: patch }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["notification-prefs"] });
      toast.success(
        vars.autoOpenInbound !== undefined
          ? `Auto-Öffnen ${vars.autoOpenInbound ? "aktiviert" : "deaktiviert"}`
          : `Push ${vars.pushEnabled ? "aktiviert" : "deaktiviert"}`,
      );
    },
    onError: (e: any) => toast.error(e?.message ?? "Konnte Einstellung nicht speichern."),
  });

  const handlePushToggle = async (checked: boolean) => {
    await mutate.mutateAsync({ pushEnabled: checked });
    if (checked) {
      try { await subscribe(); }
      catch (e: any) { toast.error(e?.message ?? "Push konnte nicht aktiviert werden."); }
    } else {
      await unsubscribe();
    }
  };

  const isIos = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isStandalone = typeof window !== "undefined" && (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as any).standalone === true
  );

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="font-medium flex items-center gap-2"><Bell className="h-4 w-4" /> Anruf-Benachrichtigungen</h2>
        <p className="text-sm text-muted-foreground">
          Eingehende Anrufe werden erkannt und können dich auch bei gesperrtem Bildschirm benachrichtigen.
        </p>
      </div>

      <label className="flex items-start gap-3 cursor-pointer">
        <Switch
          checked={autoOpen}
          onCheckedChange={(v) => mutate.mutate({ autoOpenInbound: v })}
          disabled={mutate.isPending}
        />
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 font-medium text-sm">
            <PhoneIncoming className="h-3.5 w-3.5" /> Kontaktkarte automatisch öffnen
          </div>
          <p className="text-xs text-muted-foreground">
            Bei eingehendem Anruf wird der passende Lead sofort geöffnet. Standardmäßig aktiv.
          </p>
        </div>
      </label>

      <label className="flex items-start gap-3 cursor-pointer">
        <Switch
          checked={pushEnabled}
          onCheckedChange={handlePushToggle}
          disabled={mutate.isPending || busy}
        />
        <div className="space-y-0.5 flex-1">
          <div className="flex items-center gap-2 font-medium text-sm">
            {pushEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            Push-Benachrichtigungen (auch bei geschlossener App)
          </div>
          <p className="text-xs text-muted-foreground">
            Wird auch ausgelöst, wenn das Handy gesperrt oder die App geschlossen ist.
          </p>
          {pushEnabled && status === "denied" && (
            <p className="text-xs text-destructive flex items-center gap-1 mt-1">
              <AlertCircle className="h-3 w-3" /> Benachrichtigungen sind im Browser blockiert. Bitte in den Browser-Einstellungen freigeben.
            </p>
          )}
          {pushEnabled && status === "unsupported" && (
            <p className="text-xs text-destructive flex items-center gap-1 mt-1">
              <AlertCircle className="h-3 w-3" /> Dieser Browser unterstützt keine Web-Push. {isIos && !isStandalone && "Auf iOS bitte App zum Homescreen hinzufügen."}
            </p>
          )}
          {pushEnabled && (status === "granted-no-sub" || status === "default") && (
            <Button size="sm" variant="outline" className="mt-2" onClick={() => subscribe().catch(() => {})} disabled={busy}>
              Push jetzt einrichten
            </Button>
          )}
          {pushEnabled && status === "subscribed" && (
            <p className="text-xs text-emerald-600 mt-1">✓ Auf diesem Gerät aktiv</p>
          )}
          {isIos && !isStandalone && (
            <p className="text-xs text-muted-foreground mt-1">
              iOS-Hinweis: Push funktioniert nur in der zum Home-Bildschirm hinzugefügten App (Teilen → „Zum Home-Bildschirm").
            </p>
          )}
        </div>
      </label>
    </Card>
  );
}
