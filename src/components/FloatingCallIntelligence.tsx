import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { useActiveCall } from "@/lib/active-call";
import { hangupTelephonyCall } from "@/lib/telephony-api.functions";
import { LiveCallIntelligencePanel } from "@/components/LiveCallIntelligencePanel";
import { ScreenHintCard, type ScreenHint } from "@/components/call-intelligence/ScreenHintCard";
import { Button } from "@/components/ui/button";
import { Phone, ChevronDown, ChevronUp, PhoneOff, Loader2, EyeOff, Mic, Monitor } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { ScreenCaptureManager } from "@/lib/screen-capture";
import { useTelephonyCaps } from "@/lib/telephonyCapabilities";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";

const TOUR_KEY = "live_coach_intro";
const SCREEN_FRAME_LIMIT_KEY = "anwalt.screen_frames.v1";

/**
 * Floating, non-blocking overlay ("Live Coach"). Shown only on the rep's
 * screen — never visible or audible to the call partner. Auto-starts the
 * Live Coach panel for every active outbound call. The first time a user
 * sees it, an intro modal explains that the hints are private.
 */
export function FloatingCallIntelligence() {
  const { active, endCall } = useActiveCall();
  const auth = useAuth();
  const userId = auth.user?.id ?? null;
  const orgId = auth.membership?.organization_id ?? null;
  const [minimized, setMinimized] = useState(false);
  const [hangingUp, setHangingUp] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  const [screenCaptureActive, setScreenCaptureActive] = useState(false);
  const [screenHint, setScreenHint] = useState<ScreenHint | null>(null);
  const [screenConfig, setScreenConfig] = useState<{ enabled: boolean; interval_seconds: number; max_frames_per_call: number }>({
    enabled: true,
    interval_seconds: 8,
    max_frames_per_call: 50,
  });
  const screenCapture = useRef<ScreenCaptureManager | null>(null);
  const framesSentRef = useRef(0);
  const hangup = useServerFn(hangupTelephonyCall);
  const { data: caps } = useTelephonyCaps(orgId);

  // Screen-Analyse-Konfiguration aus Settings laden (org-scoped, mit Defaults).
  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("settings")
        .select("value")
        .eq("organization_id", orgId)
        .eq("key", "screen_analysis_config")
        .maybeSingle();
      if (cancelled) return;
      const v = (data?.value ?? {}) as any;
      setScreenConfig({
        enabled: v.enabled ?? true,
        interval_seconds: Math.max(3, Number(v.interval_seconds) || 8),
        max_frames_per_call: Math.max(1, Number(v.max_frames_per_call) || 50),
      });
    })();
    return () => { cancelled = true; };
  }, [orgId]);

  // Realtime-Subscription für Screen-Hints.
  useEffect(() => {
    if (!active?.sessionKey) return;
    const ch = supabase
      .channel(`call:${active.sessionKey}`)
      .on("broadcast", { event: "screen_hint" }, ({ payload }) => {
        setScreenHint(payload as ScreenHint);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [active?.sessionKey]);

  // Cleanup Screen-Capture bei Call-Ende.
  useEffect(() => {
    if (!active) {
      screenCapture.current?.stop();
      screenCapture.current = null;
      setScreenCaptureActive(false);
      setScreenHint(null);
    }
  }, [active]);

  // First-time intro for Live Coach (per user, persisted via user_feature_tours).
  useEffect(() => {
    if (!active || !userId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("user_feature_tours")
        .select("status")
        .eq("user_id", userId)
        .eq("tour_key", TOUR_KEY)
        .maybeSingle();
      if (cancelled) return;
      if (!data || data.status !== "completed") setShowIntro(true);
    })();
    return () => { cancelled = true; };
  }, [active, userId]);

  const completeIntro = async () => {
    setShowIntro(false);
    if (!userId) return;
    await supabase
      .from("user_feature_tours")
      .upsert(
        { user_id: userId, tour_key: TOUR_KEY, status: "completed", completed_at: new Date().toISOString() },
        { onConflict: "user_id,tour_key" },
      );
  };

  if (!active || !auth.membership?.organization_id) return null;

  const requestFinalizeAndClose = async () => {
    if (hangingUp) return;
    setHangingUp(true);
    try {
      if (!active.telephonyCallId) {
        toast.message("Kein API-Anruf zum Beenden — bitte am Endgerät auflegen.");
        return;
      }
      const res: any = await hangup({
        data: {
          telephony_call_id: active.telephonyCallId,
          reason: "user_hangup_floating",
        },
      });
      if (res?.terminated_remotely) {
        toast.success("Anruf wurde an der Telefonanlage beendet.");
      } else {
        toast.message(res?.message ?? "Kein API-Anruf zum Beenden gefunden — bitte am Mobiltelefon / Headset auflegen.");
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Anruf konnte nicht beendet werden — bitte am Endgerät auflegen.");
    }
    window.dispatchEvent(new CustomEvent("live-call:finalize", { detail: { sessionKey: active.sessionKey } }));
    setTimeout(() => { setHangingUp(false); endCall(); }, 300);
  };

  // Live Coach braucht einen Live-Audio-Stream. Provider wie Placetel/Sipgate
  // liefern den nicht — dann nur Hinweis + Auflegen-Button zeigen.
  if (caps && !caps.liveAudio) {
    return (
      <div className="fixed bottom-2 right-2 left-2 sm:left-auto sm:bottom-4 sm:right-4 z-50 sm:w-[min(420px,calc(100vw-2rem))] rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-amber-900 dark:text-amber-100 text-sm">
              Live Coach nicht verfügbar
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-200 mt-1">
              {caps.providerLabel} überträgt keinen Live-Audio-Stream. Live Coach kann nur
              <strong> nach dem Gespräch</strong> auswerten — Zusammenfassung, Protokoll und
              Aufgaben werden automatisch erzeugt.
            </p>
            <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 mt-2">
              Für Echtzeit-Coaching: <strong>Twilio</strong> oder <strong>Telnyx</strong> als
              Anbieter in den Telefonie-Einstellungen wählen.
            </p>
          </div>
          <Button
            size="sm"
            variant="destructive"
            className="h-7 gap-1.5 px-2 shrink-0"
            onClick={requestFinalizeAndClose}
            disabled={hangingUp}
          >
            {hangingUp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PhoneOff className="h-3.5 w-3.5" />}
            <span className="text-xs">Auflegen</span>
          </Button>
        </div>
      </div>
    );
  }

  const handleToggleScreenCapture = async () => {
    if (!active?.sessionKey) return;
    if (screenCaptureActive) {
      screenCapture.current?.stop();
      screenCapture.current = null;
      setScreenCaptureActive(false);
      toast.message("Bildschirm-Analyse beendet.");
      return;
    }
    if (!screenConfig.enabled) {
      toast.error("Bildschirm-Analyse ist in den Admin-Einstellungen deaktiviert.");
      return;
    }
    framesSentRef.current = 0;
    const sessionKey = active.sessionKey;
    const callContext = {
      caseId: active.caseId ?? null,
      contactId: active.contactId ?? null,
      callType: active.callType ?? null,
    };
    const manager = new ScreenCaptureManager(
      async (base64) => {
        if (framesSentRef.current >= screenConfig.max_frames_per_call) {
          screenCapture.current?.stop();
          screenCapture.current = null;
          setScreenCaptureActive(false);
          toast.message(`Frame-Limit (${screenConfig.max_frames_per_call}) erreicht — Analyse pausiert.`);
          return;
        }
        framesSentRef.current += 1;
        try {
          await supabase.functions.invoke("analyze-screen-frame", {
            body: { sessionKey, base64Image: base64, callContext },
          });
        } catch (e) {
          console.warn("[screen-capture] invoke failed", e);
        }
      },
      screenConfig.interval_seconds,
      () => {
        setScreenCaptureActive(false);
        toast.message("Bildschirmfreigabe beendet.");
      },
    );
    const started = await manager.start();
    if (started) {
      screenCapture.current = manager;
      setScreenCaptureActive(true);
      toast.success("Bildschirm-Analyse aktiv — Screenshots werden nicht gespeichert.");
    }
  };

  return (
    <>
      <Dialog open={showIntro} onOpenChange={(o) => !o && completeIntro()}>
        <DialogContent className="max-w-sm text-center">
          <DialogHeader className="items-center">
            <div className="mx-auto h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
              <Mic className="h-5 w-5 text-primary" />
            </div>
            <DialogTitle className="font-serif text-lg mt-2">Live Coach ist aktiv</DialogTitle>
            <DialogDescription className="text-sm">
              Ich flüstere dir während des Gesprächs Hinweise zu — <strong>nur du siehst sie</strong>.<br />
              Dein Gesprächspartner weiß nichts davon.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button className="w-full" onClick={completeIntro}>Verstanden — los geht's</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="fixed bottom-2 right-2 left-2 sm:left-auto sm:bottom-4 sm:right-4 z-50 sm:w-[min(460px,calc(100vw-2rem))] max-h-[85vh] overflow-hidden rounded-lg border bg-card shadow-2xl flex flex-col">
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b bg-primary/5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-destructive opacity-75 animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-destructive" />
            </span>
            <Phone className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="text-xs font-medium truncate">Live Coach · {active.phone}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-muted-foreground/80 px-1.5 py-0.5 rounded border border-border/60">
                    <EyeOff className="h-3 w-3" />
                    Nur für dich sichtbar
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[240px] text-xs">
                  Live Coach ist nur auf deinem Bildschirm sichtbar. Dein Gesprächspartner sieht und hört diese Hinweise nicht.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            {screenConfig.enabled && (
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="sm"
                      variant={screenCaptureActive ? "default" : "ghost"}
                      className="h-7 px-2 gap-1"
                      onClick={handleToggleScreenCapture}
                      title={screenCaptureActive ? "Bildschirm-Analyse beenden" : "Bildschirm-Analyse starten"}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      {screenCaptureActive && (
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        </span>
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-[260px] text-xs">
                    {screenCaptureActive
                      ? "Bildschirm-Analyse läuft. Klicken zum Beenden. Screenshots werden nicht gespeichert."
                      : "Teile deinen Bildschirm — die KI gibt dir Hinweise zum sichtbaren Inhalt."}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setMinimized((m) => !m)} title={minimized ? "Aufklappen" : "Minimieren"}>
              {minimized ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
            <Button size="sm" variant="destructive" className="h-7 gap-1.5 px-2" onClick={requestFinalizeAndClose} disabled={hangingUp} title="Anruf beenden (Telefonanlage + KI-Zusammenfassung)">
              {hangingUp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PhoneOff className="h-3.5 w-3.5" />}
              <span className="text-xs">Auflegen</span>
            </Button>
          </div>
        </div>
        {screenHint && screenHint.content_type !== "nothing_relevant" && (
          <div className="px-2 pt-1">
            <ScreenHintCard hint={screenHint} onDismiss={() => setScreenHint(null)} />
          </div>
        )}
        {!minimized && (
          <div className="overflow-y-auto p-2">
            <LiveCallIntelligencePanel
              organizationId={auth.membership.organization_id}
              caseId={active.caseId ?? null}
              contactId={active.contactId ?? null}
              sessionKey={active.sessionKey}
              callActivityId={active.callActivityId ?? null}
              scriptIdOverride={active.scriptId ?? null}
              autoStart
              compact
              onFinalized={endCall}
            />
          </div>
        )}
      </div>
    </>
  );
}
