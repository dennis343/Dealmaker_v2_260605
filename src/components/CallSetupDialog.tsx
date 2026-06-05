// Vor-Anruf-Auswahl: Anruftyp (Opening/Setting/Closing/Discovery) + passendes Live-Skript.
// - Wenn caseId vorhanden: Vorschlag aus pipeline_stages.default_call_type / default_script_id der Stage des Deals.
// - Wenn nur contactId: Anruftyp ist Pflichtfeld, kein Vorschlag.
// - Skript-Liste wird gefiltert nach gewähltem Typ (script_type), bleibt aber frei wählbar.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Phone, ScrollText, Sparkles, Shield, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import type { CallType } from "@/lib/active-call";

type ScriptRow = {
  id: string; name: string; script_type: string;
  is_default: boolean; user_id: string | null;
};

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  organizationId: string;
  caseId?: string | null;
  contactId?: string | null;
  phone: string;
  /** "phone" (default) zeigt nur einen Info-Hinweis, "zoom"/"meet" verlangt manuelle Einwilligungs-Bestätigung. */
  videoMode?: "zoom" | "meet" | null;
  /** Wird ausgelöst, sobald der User bestätigt hat. Empfänger startet dann den Provider-Link + ActiveCall. */
  onConfirm: (chosen: { callType: CallType; scriptId: string | null }) => void;
}

const CALL_TYPE_LABELS: Record<CallType, string> = {
  opening: "Opening · Erstkontakt",
  setting: "Setting · Terminierung",
  closing: "Closing · Abschluss",
  discovery: "Discovery · Bedarfsanalyse",
};

const DEFAULT_VIDEO_REMINDER =
  '"Dieses Gespräch wird zu Coaching-Zwecken KI-analysiert. Die Hinweise sind nur für mich als Berater sichtbar."';

export function CallSetupDialog({ open, onOpenChange, organizationId, caseId, contactId, phone, videoMode = null, onConfirm }: Props) {
  const [callType, setCallType] = useState<CallType | "">("");
  const [scriptId, setScriptId] = useState<string>("");
  const [touched, setTouched] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);

  // Video-Consent-Settings (live_coach_video_consent)
  const { data: videoConsent } = useQuery({
    queryKey: ["live-coach-video-consent", organizationId],
    enabled: open && !!organizationId && !!videoMode,
    queryFn: async () => {
      const { data } = await supabase
        .from("settings")
        .select("value")
        .eq("organization_id", organizationId)
        .eq("key", "live_coach_video_consent")
        .maybeSingle();
      const v = (data?.value ?? {}) as {
        method?: string;
        reminder_text?: string;
        require_confirmation?: boolean;
      };
      return {
        reminderText: v.reminder_text ?? DEFAULT_VIDEO_REMINDER,
        requireConfirmation: v.require_confirmation ?? true,
      };
    },
  });
  const requireConsent = !!videoMode && (videoConsent?.requireConfirmation ?? true);
  const reminderText = videoConsent?.reminderText ?? DEFAULT_VIDEO_REMINDER;

  // Stage-Defaults aus dem Deal (nur wenn caseId vorhanden)
  const { data: stageDefaults } = useQuery({
    queryKey: ["call-setup-stage-defaults", caseId],
    enabled: open && !!caseId,
    queryFn: async () => {
      const { data: deal } = await supabase.from("deals").select("stage_id").eq("id", caseId!).maybeSingle();
      if (!deal?.stage_id) return null;
      const { data: stage } = await supabase
        .from("pipeline_stages")
        .select("id, name, default_call_type, default_script_id")
        .eq("id", deal.stage_id)
        .maybeSingle();
      return stage as { id: string; name: string; default_call_type: string | null; default_script_id: string | null } | null;
    },
  });

  // Verfügbare Skripte der Org (gefiltert nach Rollen/User-Freigaben)
  const { data: scripts } = useQuery({
    queryKey: ["call-setup-scripts", organizationId],
    enabled: open && !!organizationId,
    queryFn: async () => {
      const [{ data: rows }, { data: assigns }, me] = await Promise.all([
        supabase.from("call_scripts" as any).select("id, name, script_type, is_default, user_id")
          .eq("organization_id", organizationId).eq("is_active", true)
          .order("is_default", { ascending: false }).order("name"),
        supabase.from("call_script_assignments" as any).select("script_id, role_id, user_id")
          .eq("organization_id", organizationId),
        supabase.auth.getUser(),
      ]);
      const userId = me.data.user?.id ?? null;
      const { data: mem } = await supabase.from("organization_members")
        .select("role_id").eq("organization_id", organizationId).eq("user_id", userId ?? "").maybeSingle();
      const { filterAccessibleScripts } = await import("@/lib/script-access");
      return filterAccessibleScripts((rows ?? []) as any, (assigns ?? []) as any, userId, mem?.role_id ?? null) as ScriptRow[];
    },
  });

  // Defaults auf Basis der Stage anwenden, sobald Daten da sind und User nichts geändert hat
  useEffect(() => {
    if (!open || touched) return;
    const stageType = stageDefaults?.default_call_type as CallType | "none" | null | undefined;
    if (stageType && stageType !== "none") setCallType(stageType);
    if (stageDefaults?.default_script_id) {
      setScriptId(stageDefaults.default_script_id);
    } else if (stageType && stageType !== "none" && scripts?.length) {
      // Fallback: erstes Skript mit passendem Typ, sonst Standard-Skript der Org
      const match = scripts.find((s) => s.script_type === stageType) ?? scripts.find((s) => s.is_default) ?? scripts[0];
      setScriptId(match?.id ?? "");
    } else if (!stageType && scripts?.length) {
      const def = scripts.find((s) => s.is_default);
      if (def) setScriptId(def.id);
    }
  }, [open, touched, stageDefaults, scripts]);

  // Reset, wenn Dialog geschlossen wird
  useEffect(() => {
    if (!open) {
      setCallType("");
      setScriptId("");
      setTouched(false);
      setConsentConfirmed(false);
      setCopied(false);
    }
  }, [open]);

  // Skript-Liste optisch nach passendem Typ sortieren
  const orderedScripts = useMemo(() => {
    if (!scripts) return [] as ScriptRow[];
    if (!callType) return scripts;
    return [...scripts].sort((a, b) => {
      const ax = a.script_type === callType ? 0 : 1;
      const bx = b.script_type === callType ? 0 : 1;
      return ax - bx || a.name.localeCompare(b.name);
    });
  }, [scripts, callType]);

  const noCase = !caseId;
  const canConfirm = !!callType && (!requireConsent || consentConfirmed);

  const copyReminder = async () => {
    try {
      await navigator.clipboard.writeText(reminderText);
      setCopied(true);
      toast.success("Hinweis kopiert");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Kopieren fehlgeschlagen");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif">
            <Phone className="h-4 w-4" /> Anruf vorbereiten
          </DialogTitle>
          <DialogDescription className="text-xs">
            Nummer: <span className="font-mono">{phone}</span>
            {noCase && (
              <span className="block mt-1 text-amber-700 dark:text-amber-300">
                Kein aktiver Lead — bitte Anruftyp explizit wählen.
              </span>
            )}
            {!noCase && stageDefaults && (
              <span className="block mt-1 text-muted-foreground">
                Phase: <Badge variant="outline" className="ml-1 text-[10px]">{stageDefaults.name}</Badge>
                {stageDefaults.default_call_type && stageDefaults.default_call_type !== "none" && (
                  <span className="ml-1">· Vorschlag: {CALL_TYPE_LABELS[stageDefaults.default_call_type as CallType] ?? stageDefaults.default_call_type}</span>
                )}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs uppercase text-muted-foreground">Anruftyp *</Label>
            <Select
              value={callType}
              onValueChange={(v) => { setCallType(v as CallType); setTouched(true); }}
            >
              <SelectTrigger><SelectValue placeholder="Welche Art Call?" /></SelectTrigger>
              <SelectContent>
                {(Object.keys(CALL_TYPE_LABELS) as CallType[]).map((k) => (
                  <SelectItem key={k} value={k}>{CALL_TYPE_LABELS[k]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs uppercase text-muted-foreground flex items-center gap-1.5">
              <ScrollText className="h-3 w-3" /> Live-Skript
            </Label>
            <Select
              value={scriptId || "__none__"}
              onValueChange={(v) => { setScriptId(v === "__none__" ? "" : v); setTouched(true); }}
            >
              <SelectTrigger><SelectValue placeholder="Kein Skript" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Kein Skript —</SelectItem>
                {orderedScripts.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    <span className="flex items-center gap-1.5">
                      {s.name}
                      <span className="text-[10px] uppercase text-muted-foreground">{s.script_type}</span>
                      {s.is_default && <span className="text-[10px]">★</span>}
                      {!s.user_id && <span className="text-[10px] text-muted-foreground">· Org</span>}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {callType && scripts && !scripts.some((s) => s.script_type === callType) && (
              <p className="text-[10px] text-amber-700 dark:text-amber-300 flex items-start gap-1">
                <Sparkles className="h-3 w-3 mt-0.5 shrink-0" />
                Noch kein {CALL_TYPE_LABELS[callType]}-Skript hinterlegt — du kannst eines unter <em>Profil → Skripte</em> anlegen.
              </p>
            )}
          </div>
          {videoMode ? (
            <div className="space-y-2 rounded-md border border-emerald-300/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
                <Shield className="h-3.5 w-3.5" /> Datenschutz-Hinweis ({videoMode === "zoom" ? "Zoom" : "Google Meet"})
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Live Coach analysiert dieses Gespräch per KI. Die Analyse ist <strong>nur für dich</strong> sichtbar — dein Gesprächspartner sieht nichts.
                Bitte informiere ihn vor Beginn:
              </p>
              <div className="rounded bg-background border p-2 text-[11px] italic flex items-start gap-2">
                <span className="flex-1">{reminderText}</span>
                <Button size="sm" variant="ghost" className="h-6 w-6 p-0 shrink-0" onClick={copyReminder} title="Kopieren">
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>
              {requireConsent && (
                <label className="flex items-start gap-2 text-[11px] cursor-pointer">
                  <Checkbox
                    checked={consentConfirmed}
                    onCheckedChange={(v) => setConsentConfirmed(v === true)}
                    className="mt-0.5"
                  />
                  <span>Ich habe meinen Gesprächspartner informiert.</span>
                </label>
              )}
            </div>
          ) : (
            <p className="text-[10px] text-muted-foreground flex items-center gap-1">
              <Shield className="h-3 w-3 text-emerald-600" />
              Live Coach ist aktiv · Einwilligungshinweis wird automatisch beim Call-Start abgespielt
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Abbrechen</Button>
          <Button
            disabled={!canConfirm}
            onClick={() => {
              onConfirm({ callType: callType as CallType, scriptId: scriptId || null });
              onOpenChange(false);
            }}
          >
            <Phone className="h-3.5 w-3.5 mr-1.5" /> Anruf starten
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
