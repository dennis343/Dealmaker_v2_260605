// Live-Teleprompter für Setting-/Closing-Skripte während eines Calls.
// - Zeigt die aktuelle Sektion mit aufgelösten Merge-Tags
// - Wechselt automatisch die Sektion, wenn die KI passende Trigger im Kunden-Sprech erkennt
// - Erlaubt manuelles Vor-/Zurückblättern
// - Hebt fehlende Felder hervor (▢ field_key)
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronLeft, ChevronRight, ScrollText, Target, AlertTriangle, Sparkles, Lightbulb, X, ThumbsUp, ThumbsDown, AArrowDown, AArrowUp } from "lucide-react";
import {
  renderMergedSegments,
  matchSectionWithConfidence,
  type CallScript,
  type ScriptSection,
  type MergeContext,
} from "@/lib/script-merge";

type CoachTip = {
  id: string | null;
  kind: "info" | "warning" | "opportunity";
  tip: string;
  reason: string | null;
  at: number;
  feedback: "helpful" | "not_helpful" | null;
};

interface Props {
  organizationId: string;
  caseId?: string | null;
  contactId?: string | null;
  /** Letzter Kunden-Sprech (windowed transcript), damit Sektionswechsel automatisch passieren. */
  customerWindow: string;
  /** Optional: vor dem Anruf gewähltes Skript überschreibt das Standard-Skript. */
  scriptIdOverride?: string | null;
}

export function CallScriptTeleprompter({ organizationId, caseId, contactId, customerWindow, scriptIdOverride }: Props) {
  const [scriptId, setScriptId] = useState<string | null>(null);
  const [sectionIdx, setSectionIdx] = useState(0);
  const [autoFollow, setAutoFollow] = useState(true);
  const [pendingHint, setPendingHint] = useState<{ title: string; reasons: string[]; idx: number } | null>(null);
  const [coachTip, setCoachTip] = useState<CoachTip | null>(null);
  const [coachEnabled, setCoachEnabled] = useState(true);
  const [coachLoading, setCoachLoading] = useState(false);
  // Schriftgröße des Skripts (px) — persistiert pro Nutzer im Browser.
  const [fontPx, setFontPx] = useState<number>(() => {
    if (typeof window === "undefined") return 17;
    const raw = window.localStorage.getItem("call-script-font-px");
    const n = raw ? parseInt(raw, 10) : NaN;
    return Number.isFinite(n) && n >= 13 && n <= 32 ? n : 17;
  });
  useEffect(() => {
    if (typeof window !== "undefined") window.localStorage.setItem("call-script-font-px", String(fontPx));
  }, [fontPx]);
  const lastSwitchAt = useRef<number>(0);
  const lastCoachAt = useRef<number>(0);
  const recentTipsRef = useRef<string[]>([]);
  const lastCoachWindowRef = useRef<string>("");
  // Analytics-Tracking
  const wasAutoRef = useRef<boolean>(false);
  const lastConfidenceRef = useRef<number | null>(null);
  const currentTrackRef = useRef<{
    scriptId: string;
    versionNo: number | null;
    sectionId: string;
    sectionTitle: string;
    sectionIndex: number;
    enteredAt: number;
    wasAuto: boolean;
    confidence: number | null;
  } | null>(null);

  // Skripte laden (gefiltert über call_script_assignments)
  const { data: scripts } = useQuery({
    queryKey: ["call-scripts", organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const [{ data: rows }, { data: assigns }, me] = await Promise.all([
        supabase.from("call_scripts" as any).select("*")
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
      return filterAccessibleScripts((rows ?? []) as any, (assigns ?? []) as any, userId, mem?.role_id ?? null) as unknown as CallScript[];
    },
  });

  // Override (vor dem Call gewählt) hat Vorrang vor Default
  useEffect(() => {
    if (scriptIdOverride && scriptIdOverride !== scriptId) {
      setScriptId(scriptIdOverride);
      setSectionIdx(0);
    }
  }, [scriptIdOverride, scriptId]);

  // Default-Skript automatisch wählen, falls noch keines aktiv und kein Override
  useEffect(() => {
    if (scriptId || scriptIdOverride || !scripts?.length) return;
    const def = scripts.find((s) => s.is_default) ?? scripts[0];
    setScriptId(def.id);
  }, [scripts, scriptId, scriptIdOverride]);

  const script = useMemo(() => scripts?.find((s) => s.id === scriptId) ?? null, [scripts, scriptId]);
  const sections: ScriptSection[] = script?.sections ?? [];

  // Merge-Kontext zusammenbauen: contact + deal + custom_field_values
  const { data: ctx } = useQuery<MergeContext>({
    queryKey: ["script-merge-ctx", caseId, contactId],
    enabled: !!(caseId || contactId),
    queryFn: async () => {
      const out: MergeContext = {};
      if (contactId) {
        const { data } = await supabase.from("contacts").select("*").eq("id", contactId).maybeSingle();
        if (data) {
          for (const [k, v] of Object.entries(data)) {
            if (v !== null && v !== undefined && typeof v !== "object") out[k] = v as any;
          }
        }
      }
      if (caseId) {
        const { data } = await supabase.from("deals").select("*").eq("id", caseId).maybeSingle();
        if (data) {
          for (const [k, v] of Object.entries(data)) {
            if (v !== null && v !== undefined && typeof v !== "object") out[k] = v as any;
          }
          if (data.title) out["deal_title"] = data.title;
        }

        // Custom field values mit field_key als Schlüssel
        const { data: rows } = await supabase
          .from("custom_field_values")
          .select("value, custom_field_definitions!inner(field_key)")
          .eq("entity", "deal")
          .eq("entity_id", caseId);
        for (const r of (rows ?? []) as any[]) {
          const key = r.custom_field_definitions?.field_key;
          const v = r.value;
          if (key && v !== null && v !== undefined && v !== "") {
            out[key] = typeof v === "object" ? JSON.stringify(v) : v;
          }
        }
      }
      return out;
    },
  });

  // Auto-Follow mit Konfidenz + Hysterese:
  // - Nur wechseln, wenn Confidence ≥ 0.55 UND Margin ≥ 0.25
  // - Mind. 4 s seit letztem Wechsel (verhindert Ping-Pong)
  // - Bei mittlerer Konfidenz (≥ 0.35) Hinweis einblenden, ohne zu springen
  useEffect(() => {
    if (!autoFollow || !customerWindow || sections.length === 0) return;
    const { section: hit, confidence, margin, reasons } =
      matchSectionWithConfidence(sections, customerWindow);
    if (!hit) { setPendingHint(null); return; }
    const idx = sections.findIndex((s) => s.id === hit.id);
    if (idx < 0 || idx === sectionIdx) { setPendingHint(null); return; }

    const now = Date.now();
    const recentlySwitched = now - lastSwitchAt.current < 4000;
    const strongEnough = confidence >= 0.55 && margin >= 0.25;

    if (strongEnough && !recentlySwitched) {
      wasAutoRef.current = true;
      lastConfidenceRef.current = confidence;
      setSectionIdx(idx);
      lastSwitchAt.current = now;
      setPendingHint(null);
    } else if (confidence >= 0.35) {
      setPendingHint({ title: hit.title, reasons, idx });
    } else {
      setPendingHint(null);
    }
  }, [customerWindow, autoFollow, sections, sectionIdx]);

  // Live-Coach-Tipps: alle ~15s einen kurzen Tipp via Lovable AI Gateway holen,
  // wenn sich der Kunden-Sprech merklich verändert hat. Tipp läuft nach 25 s aus.
  useEffect(() => {
    if (!coachEnabled) return;
    if (!script || !sections[sectionIdx]) return;
    const win = (customerWindow ?? "").trim();
    if (win.length < 12) return;
    const now = Date.now();
    if (now - lastCoachAt.current < 15_000) return;
    if (win === lastCoachWindowRef.current) return;
    lastCoachAt.current = now;
    lastCoachWindowRef.current = win;
    const sec = sections[sectionIdx];
    setCoachLoading(true);
    supabase.functions
      .invoke("script-coach-tip", {
        body: {
          call_type: script.script_type,
          section_title: sec.title,
          section_body: sec.body,
          section_goal: sec.goal ?? "",
          customer_window: win,
          recent_tips: recentTipsRef.current,
          script_id: script.id,
          section_id: sec.id,
          version_no:
            (script as any).published_version_no ?? (script as any).current_version_no ?? null,
        },
      })
      .then(async ({ data }) => {
        const r = data as any;
        if (r?.ok && r.kind && r.kind !== "none" && r.tip) {
          const enteredAt = currentTrackRef.current?.enteredAt ?? Date.now();
          const versionNo =
            (script as any).published_version_no ?? (script as any).current_version_no ?? null;
          const secsSinceSection = Math.max(
            0,
            Math.round((Date.now() - enteredAt) / 1000),
          );
          // Tipp-Event protokollieren (für Auswertungs-Dashboard & Feedback)
          let insertedId: string | null = null;
          try {
            const { data: u } = await supabase.auth.getUser();
            if (u.user) {
              const { data: ins } = await supabase
                .from("call_script_coach_tip_events" as any)
                .insert({
                  organization_id: organizationId,
                  user_id: u.user.id,
                  script_id: script.id,
                  version_no: versionNo,
                  case_id: caseId ?? null,
                  section_id: sec.id,
                  section_title: sec.title,
                  kind: r.kind,
                  tip: r.tip,
                  reason: r.reason ?? null,
                  seconds_since_section_entered: secsSinceSection,
                })
                .select("id")
                .maybeSingle();
              insertedId = (ins as any)?.id ?? null;
            }
          } catch {/* tracking nicht stören */}
          setCoachTip({
            id: insertedId,
            kind: r.kind,
            tip: r.tip,
            reason: r.reason ?? null,
            at: Date.now(),
            feedback: null,
          });
          recentTipsRef.current = [...recentTipsRef.current, r.tip].slice(-5);
        }
      })
      .catch((e) => console.warn("coach-tip failed", e))
      .finally(() => setCoachLoading(false));
  }, [customerWindow, coachEnabled, script, sections, sectionIdx]);

  // Dismiss-Helfer: schreibt dismissed_at in das Tipp-Event und blendet aus.
  const dismissCoachTip = (markDismissed: boolean) => {
    setCoachTip((prev) => {
      if (markDismissed && prev?.id) {
        void supabase
          .from("call_script_coach_tip_events" as any)
          .update({ dismissed_at: new Date().toISOString() })
          .eq("id", prev.id);
      }
      return null;
    });
  };

  // Feedback (helpful / not_helpful) für aktuellen Tipp speichern.
  const submitCoachFeedback = (value: "helpful" | "not_helpful") => {
    setCoachTip((prev) => {
      if (!prev) return prev;
      if (prev.id) {
        void supabase
          .from("call_script_coach_tip_events" as any)
          .update({ feedback: value, feedback_at: new Date().toISOString() })
          .eq("id", prev.id);
      }
      return { ...prev, feedback: value };
    });
  };

  // Tipps automatisch nach 25 Sekunden ausblenden
  useEffect(() => {
    if (!coachTip) return;
    const t = setTimeout(() => dismissCoachTip(true), 25_000);
    return () => clearTimeout(t);
  }, [coachTip]);

  // Beim Sektionswechsel zurücksetzen
  useEffect(() => { setCoachTip(null); recentTipsRef.current = []; }, [sectionIdx, scriptId]);

  // Section-Analytics: pro Sektion ein Event mit Eintritts-/Austrittszeit + war-Auto-Flag.
  useEffect(() => {
    if (!script || !sections[sectionIdx]) return;
    const sec = sections[sectionIdx];
    const versionNo =
      (script as any).published_version_no ?? (script as any).current_version_no ?? null;
    // Vorheriges Event finalisieren (in DB schreiben).
    const finalize = async (track: NonNullable<typeof currentTrackRef.current>) => {
      const exitedAt = new Date();
      const enteredAt = new Date(track.enteredAt);
      const duration = Math.max(1, Math.round((exitedAt.getTime() - enteredAt.getTime()) / 1000));
      try {
        const { data: u } = await supabase.auth.getUser();
        if (!u.user) return;
        await supabase.from("call_script_section_events" as any).insert({
          organization_id: organizationId,
          user_id: u.user.id,
          script_id: track.scriptId,
          version_no: track.versionNo,
          case_id: caseId ?? null,
          section_id: track.sectionId,
          section_title: track.sectionTitle,
          section_index: track.sectionIndex,
          entered_at: enteredAt.toISOString(),
          exited_at: exitedAt.toISOString(),
          duration_sec: duration,
          was_auto: track.wasAuto,
          confidence: track.confidence,
        });
      } catch {/* still tracking nicht stören */}
    };
    if (currentTrackRef.current) {
      void finalize(currentTrackRef.current);
    }
    currentTrackRef.current = {
      scriptId: script.id,
      versionNo,
      sectionId: sec.id,
      sectionTitle: sec.title,
      sectionIndex: sectionIdx,
      enteredAt: Date.now(),
      wasAuto: wasAutoRef.current,
      confidence: lastConfidenceRef.current,
    };
    wasAutoRef.current = false;
    lastConfidenceRef.current = null;
  }, [scriptId, sectionIdx, script, sections, organizationId, caseId]);

  // Beim Unmount letztes Event abschließen.
  useEffect(() => {
    return () => {
      const t = currentTrackRef.current;
      if (!t) return;
      const exitedAt = new Date();
      const duration = Math.max(1, Math.round((exitedAt.getTime() - t.enteredAt) / 1000));
      void supabase.auth.getUser().then(({ data: u }) => {
        if (!u.user) return;
        void supabase.from("call_script_section_events" as any).insert({
          organization_id: organizationId,
          user_id: u.user.id,
          script_id: t.scriptId,
          version_no: t.versionNo,
          case_id: caseId ?? null,
          section_id: t.sectionId,
          section_title: t.sectionTitle,
          section_index: t.sectionIndex,
          entered_at: new Date(t.enteredAt).toISOString(),
          exited_at: exitedAt.toISOString(),
          duration_sec: duration,
          was_auto: t.wasAuto,
          confidence: t.confidence,
        });
      });
      currentTrackRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!scripts?.length) {
    return (
      <div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 mb-1">
          <ScrollText className="h-3.5 w-3.5" /> Live-Skript
        </div>
        Noch kein Skript hinterlegt. Lege unter <span className="font-medium">Profil → Skripte</span> dein Setting- oder Closing-Skript an.
      </div>
    );
  }

  const section = sections[sectionIdx];
  const segments = section ? renderMergedSegments(section.body, ctx ?? {}) : [];
  const missingKeys = segments.filter((s) => s.missing).map((s) => s.key!).filter(Boolean);

  return (
    <div className="rounded-md border-2 border-amber-300/60 bg-amber-50/40 dark:bg-amber-950/20 dark:border-amber-700/40 p-3 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs font-medium uppercase text-amber-800 dark:text-amber-300">
          <ScrollText className="h-3 w-3" /> Live-Skript
        </div>
        <Select value={scriptId ?? ""} onValueChange={(v) => { setScriptId(v); setSectionIdx(0); }}>
          <SelectTrigger className="h-7 text-xs flex-1 min-w-[140px] max-w-[220px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {scripts.map((s) => (
              <SelectItem key={s.id} value={s.id} className="text-xs">
                {s.name} {s.user_id ? "" : "· Org"} {s.is_default ? "· ★" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant="outline" className="text-[9px] uppercase">{script?.script_type}</Badge>
        <Button
          size="sm"
          variant={coachEnabled ? "default" : "ghost"}
          onClick={() => setCoachEnabled((v) => !v)}
          className="h-6 text-[10px] ml-auto gap-1"
          title="Live-Coach-Tipps der KI im Skript einblenden"
        >
          <Sparkles className="h-3 w-3" />
          {coachLoading ? "Coach …" : coachEnabled ? "Coach an" : "Coach aus"}
        </Button>
        <Button
          size="sm"
          variant={autoFollow ? "default" : "ghost"}
          onClick={() => setAutoFollow(!autoFollow)}
          className="h-6 text-[10px]"
          title="Sektion automatisch wechseln, wenn die KI passende Trigger erkennt"
        >
          {autoFollow ? "Auto-Follow ein" : "Auto-Follow aus"}
        </Button>
        <div className="flex items-center gap-0.5 ml-1">
          <Button size="icon" variant="ghost" className="h-6 w-6"
            onClick={() => setFontPx((px) => Math.max(13, px - 1))}
            disabled={fontPx <= 13}
            title="Skript kleiner">
            <AArrowDown className="h-3.5 w-3.5" />
          </Button>
          <span className="text-[9px] tabular-nums text-muted-foreground w-5 text-center">{fontPx}</span>
          <Button size="icon" variant="ghost" className="h-6 w-6"
            onClick={() => setFontPx((px) => Math.min(32, px + 1))}
            disabled={fontPx >= 32}
            title="Skript größer">
            <AArrowUp className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {section ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-semibold">{section.title}</div>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" className="h-6 w-6"
                onClick={() => { setAutoFollow(false); setSectionIdx(Math.max(0, sectionIdx - 1)); }}
                disabled={sectionIdx === 0}><ChevronLeft className="h-3.5 w-3.5" /></Button>
              <span className="text-[10px] text-muted-foreground tabular-nums">{sectionIdx + 1}/{sections.length}</span>
              <Button size="icon" variant="ghost" className="h-6 w-6"
                onClick={() => { setAutoFollow(false); setSectionIdx(Math.min(sections.length - 1, sectionIdx + 1)); }}
                disabled={sectionIdx >= sections.length - 1}><ChevronRight className="h-3.5 w-3.5" /></Button>
            </div>
          </div>

          {pendingHint && (
            <div className="rounded-md border border-amber-400/60 bg-amber-100/70 dark:bg-amber-900/30 px-2 py-1.5 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 text-amber-700 dark:text-amber-300 shrink-0" />
              <div className="flex-1 text-[11px] leading-snug">
                <div className="font-medium text-amber-900 dark:text-amber-200">
                  Mögliche Sektion: „{pendingHint.title}"
                </div>
                <div className="text-amber-800/80 dark:text-amber-300/80">
                  KI ist unsicher{pendingHint.reasons.length ? ` (Trigger: ${pendingHint.reasons.slice(0, 3).join(", ")})` : ""}. Wechseln?
                </div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" className="h-6 text-[10px] px-2"
                  onClick={() => setPendingHint(null)}>Bleiben</Button>
                <Button size="sm" className="h-6 text-[10px] px-2"
                  onClick={() => { setSectionIdx(pendingHint.idx); lastSwitchAt.current = Date.now(); setPendingHint(null); }}>
                  Wechseln
                </Button>
              </div>
            </div>
          )}

          {coachTip && (
            <div className={
              "rounded-md border px-2 py-1.5 flex items-start gap-2 " +
              (coachTip.kind === "warning"
                ? "border-rose-400/60 bg-rose-100/70 dark:bg-rose-950/30"
                : coachTip.kind === "opportunity"
                ? "border-emerald-400/60 bg-emerald-100/70 dark:bg-emerald-950/30"
                : "border-sky-400/60 bg-sky-100/70 dark:bg-sky-950/30")
            }>
              <Lightbulb className={
                "h-3.5 w-3.5 mt-0.5 shrink-0 " +
                (coachTip.kind === "warning"
                  ? "text-rose-700 dark:text-rose-300"
                  : coachTip.kind === "opportunity"
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-sky-700 dark:text-sky-300")
              } />
              <div className="flex-1 text-[11px] leading-snug">
                <div className="font-medium">{coachTip.tip}</div>
                {coachTip.reason && (
                  <div className="text-muted-foreground text-[10px] mt-0.5">{coachTip.reason}</div>
                )}
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-[9px] uppercase text-muted-foreground mr-0.5">Tipp hilfreich?</span>
                  <Button
                    size="icon"
                    variant={coachTip.feedback === "helpful" ? "default" : "ghost"}
                    className="h-5 w-5"
                    aria-label="Hilfreich"
                    title="Hilfreich"
                    disabled={!coachTip.id || coachTip.feedback !== null}
                    onClick={() => submitCoachFeedback("helpful")}
                  >
                    <ThumbsUp className="h-3 w-3" />
                  </Button>
                  <Button
                    size="icon"
                    variant={coachTip.feedback === "not_helpful" ? "default" : "ghost"}
                    className="h-5 w-5"
                    aria-label="Nicht hilfreich"
                    title="Nicht hilfreich"
                    disabled={!coachTip.id || coachTip.feedback !== null}
                    onClick={() => submitCoachFeedback("not_helpful")}
                  >
                    <ThumbsDown className="h-3 w-3" />
                  </Button>
                  {coachTip.feedback && (
                    <span className="text-[9px] text-muted-foreground ml-1">
                      Danke — gespeichert.
                    </span>
                  )}
                </div>
              </div>
              <Button size="icon" variant="ghost" className="h-5 w-5 shrink-0" onClick={() => dismissCoachTip(true)} aria-label="Tipp ausblenden">
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          {section.goal && (
            <div className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
              <Target className="h-3 w-3 mt-0.5 shrink-0" /> {section.goal}
            </div>
          )}

          <p className="leading-relaxed whitespace-pre-wrap font-serif" style={{ fontSize: `${fontPx}px` }}>
            {segments.map((seg, i) =>
              seg.missing ? (
                <span key={i} className="bg-rose-200/70 dark:bg-rose-900/50 text-rose-900 dark:text-rose-200 px-1 rounded font-mono text-[12px]" title={`Feld „${seg.key}" leer — bitte am Lead pflegen`}>
                  {seg.text}
                </span>
              ) : (
                <span key={i}>{seg.text}</span>
              ),
            )}
          </p>

          {missingKeys.length > 0 && (
            <div className="text-[10px] text-rose-700 dark:text-rose-300">
              Fehlende Felder: {missingKeys.join(", ")}
            </div>
          )}
        </>
      ) : (
        <div className="text-xs text-muted-foreground">Dieses Skript hat noch keine Sektionen.</div>
      )}
    </div>
  );
}
