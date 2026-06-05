// Call Outcome Picker — modal shown after a call ends.
// Persists outcome to telephony_calls and (optional) outreach_campaign_contacts,
// and triggers follow-up actions (retry scheduling, task, closer assignment).
import { useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { calculateNextAttempt, getOutreachConfig, recordReach } from "@/lib/smart-dialing";
import { useServerFn } from "@tanstack/react-start";
import { dropVoicemail } from "@/lib/fonio.functions";
import { Voicemail } from "lucide-react";
import { toast } from "sonner";

export type OutcomeKey =
  | "termin_gebucht" | "rueckruf" | "qualifiziert_uebergabe"
  | "kein_interesse" | "mailbox" | "falsche_nummer"
  | "nicht_erreichbar" | "sonstiges";

export const CALL_OUTCOMES: Array<{
  key: OutcomeKey; label: string; icon: string; tone: "good" | "warn" | "bad" | "neutral";
  reached: boolean;
}> = [
  { key: "termin_gebucht",         label: "Termin gebucht",        icon: "📅", tone: "good",    reached: true },
  { key: "rueckruf",               label: "Rückruf vereinbart",     icon: "🔄", tone: "warn",    reached: true },
  { key: "qualifiziert_uebergabe", label: "Qualifiziert—Übergabe",  icon: "👤", tone: "good",    reached: true },
  { key: "kein_interesse",         label: "Kein Interesse",         icon: "✗",  tone: "bad",     reached: true },
  { key: "mailbox",                label: "Mailbox",                icon: "📨", tone: "neutral", reached: false },
  { key: "falsche_nummer",         label: "Falsche Nummer",         icon: "❌", tone: "bad",     reached: false },
  { key: "nicht_erreichbar",       label: "Nicht erreichbar",       icon: "📵", tone: "neutral", reached: false },
  { key: "sonstiges",              label: "Sonstiges",              icon: "📝", tone: "neutral", reached: true },
];

const TONE_CLASS: Record<string, string> = {
  good:    "border-emerald-500/40 hover:bg-emerald-500/10",
  warn:    "border-amber-500/40 hover:bg-amber-500/10",
  bad:     "border-red-500/40 hover:bg-red-500/10",
  neutral: "border-muted hover:bg-accent",
};

export function CallOutcomePicker({
  open, onOpenChange,
  telephonyCallId, contactRowId, dealId, organizationId, phoneNumber,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  telephonyCallId?: string | null;
  contactRowId?: string | null; // outreach_campaign_contacts.id
  dealId?: string | null;
  organizationId: string;
  phoneNumber?: string | null;
  onSaved?: (outcome: OutcomeKey) => void;
}) {
  const [outcome, setOutcome] = useState<OutcomeKey | null>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [vmDropping, setVmDropping] = useState(false);
  const dropFn = useServerFn(dropVoicemail);

  async function handleVoicemailDrop() {
    if (!phoneNumber) { toast.error("Keine Telefonnummer verfügbar"); return; }
    setVmDropping(true);
    try {
      await dropFn({ data: { to_number: phoneNumber, deal_id: dealId ?? null, contact_id: contactRowId ?? null } });
      toast.success("Voicemail-Drop ausgelöst");
    } catch (e: any) {
      toast.error(e?.message ?? "Voicemail-Drop fehlgeschlagen");
    } finally {
      setVmDropping(false);
    }
  }

  async function save() {
    if (!outcome) return;
    setSaving(true);
    try {
      const meta = CALL_OUTCOMES.find(o => o.key === outcome)!;
      const now = new Date();

      if (telephonyCallId) {
        await supabase.from("telephony_calls")
          .update({ call_outcome: outcome, outcome_set_at: now.toISOString() })
          .eq("id", telephonyCallId);
      }

      if (contactRowId) {
        // Load campaign retry config + org-level outreach defaults in parallel
        const [{ data: row }, orgCfg] = await Promise.all([
          supabase
            .from("outreach_campaign_contacts")
            .select("attempts, campaign_id, deal_id, outreach_campaigns(retry_max,retry_delay_hours,best_time_start,best_time_end,skip_weekends)")
            .eq("id", contactRowId).maybeSingle(),
          getOutreachConfig(organizationId),
        ]);

        const c: any = row?.outreach_campaigns ?? {};
        // Per-outcome override (admin-configured) > campaign default > org default
        const rule = (orgCfg.retry_rules as any)?.[outcome] as
          | { enabled: boolean; max_attempts: number; delay_hours: number }
          | undefined;
        const retryMax = rule?.max_attempts ?? c.retry_max ?? orgCfg.retry_max;
        const retryDelay = rule?.delay_hours ?? c.retry_delay_hours ?? orgCfg.retry_delay_hours;
        const retryEnabled = rule?.enabled ?? true;
        const bestStart = c.best_time_start ?? orgCfg.best_time_start;
        const bestEnd = c.best_time_end ?? orgCfg.best_time_end;
        const skipWe = c.skip_weekends ?? orgCfg.skip_weekends;

        const newAttempts = (row?.attempts ?? 0) + 1;
        let nextAt: string | null = null;
        let status: string;

        const dealForCalc = row?.deal_id ?? dealId ?? null;
        const calc = async () =>
          dealForCalc
            ? (await calculateNextAttempt(dealForCalc, retryDelay, bestStart, bestEnd, skipWe, {
                enabled: orgCfg.smart_dialing_enabled,
                minSamples: orgCfg.smart_dialing_min_samples,
              })).toISOString()
            : new Date(Date.now() + retryDelay * 3600_000).toISOString();

        if (outcome === "falsche_nummer") {
          status = "skipped";
        } else if (outcome === "termin_gebucht") {
          // Keep contact open ('reached') so the no-show cron can detect missed appointments.
          status = "reached";
        } else if (outcome === "kein_interesse" || outcome === "qualifiziert_uebergabe") {
          status = "done";
        } else if (outcome === "rueckruf") {
          if (!retryEnabled) status = "done";
          else {
            status = "pending"; // surface in "Fällige Anrufe" tile
            nextAt = await calc();
          }
        } else if (outcome === "mailbox" || outcome === "nicht_erreichbar") {
          if (!retryEnabled || newAttempts >= retryMax) status = "not_reached";
          else {
            status = "pending";
            nextAt = await calc();
          }
        } else {
          status = "reached";
        }

        await supabase.from("outreach_campaign_contacts")
          .update({
            status, outcome, outcome_notes: notes || null,
            attempts: newAttempts, last_attempt_at: now.toISOString(),
            next_attempt_at: nextAt,
          })
          .eq("id", contactRowId);

        const reachDeal = dealForCalc;
        if (meta.reached && reachDeal) {
          await recordReach(organizationId, reachDeal, now, false);
        }
      }

      // Reach for ad-hoc calls (no campaign row): also record on success.
      if (!contactRowId && CALL_OUTCOMES.find(o => o.key === outcome)?.reached && dealId) {
        await recordReach(organizationId, dealId, new Date(), false);
      }

      // Side actions
      if (outcome === "rueckruf" && dealId) {
        const { data: { user } } = await supabase.auth.getUser();
        await supabase.from("tasks").insert({
          organization_id: organizationId, case_id: dealId,
          title: `Rückruf: ${notes || "vereinbart"}`,
          type: "follow_up", priority: "medium",
          assigned_to: user?.id, created_by: user?.id,
          due_at: new Date(Date.now() + 24*3600_000).toISOString(),
        });
      }
      if (outcome === "qualifiziert_uebergabe" && dealId) {
        const { data: deal } = await supabase.from("deals").select("assigned_closer_id, title").eq("id", dealId).maybeSingle();
        if (deal?.assigned_closer_id) {
          await supabase.from("notifications").insert({
            user_id: deal.assigned_closer_id, organization_id: organizationId,
            type: "lead_assigned",
            title: "⚡ KI-/Setter-Übergabe",
            body: `Lead „${deal.title ?? "ohne Titel"}" wartet auf Closer-Anruf.`,
            link: `/leads/${dealId}`,
            entity_type: "deal", entity_id: dealId,
          });
          await supabase.from("tasks").insert({
            organization_id: organizationId, case_id: dealId,
            title: `⚡ Übergabe: sofort anrufen`,
            type: "call", priority: "high",
            assigned_to: deal.assigned_closer_id,
            due_at: new Date().toISOString(),
          });
        }
      }
      // Note: invalid-number tracking handled via outreach_campaign_contacts.status='skipped';
      // 'falsche_nummer' outcome is also recorded on telephony_calls.call_outcome.

      toast.success("Ergebnis gespeichert");
      onSaved?.(outcome);
      onOpenChange(false);
      setOutcome(null); setNotes("");
    } catch (e: any) {
      toast.error(e?.message ?? "Speichern fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Call-Ergebnis erfassen</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {CALL_OUTCOMES.map(o => (
            <button key={o.key} type="button" onClick={() => setOutcome(o.key)}
              className={`flex items-center gap-2 rounded-md border p-3 text-left text-sm transition-colors ${TONE_CLASS[o.tone]} ${outcome === o.key ? "ring-2 ring-primary" : ""}`}>
              <span className="text-xl">{o.icon}</span>
              <span className="font-medium">{o.label}</span>
            </button>
          ))}
        </div>
        <Textarea placeholder="Notizen (optional, z. B. Rückruf-Termin)" value={notes} onChange={e => setNotes(e.target.value)} rows={3} />
        {(outcome === "mailbox" || outcome === "nicht_erreichbar") && phoneNumber && (
          <div className="rounded-md border bg-muted/40 p-3 space-y-2">
            <p className="text-xs text-muted-foreground">
              <strong className="text-foreground">Voicemail-Drop:</strong> spielt automatisch deine
              vordefinierte Mailbox-Nachricht ab (Audio-URL oder Text aus Administration → KI-Voice-Agent),
              ohne dass du selbst aufsprechen musst. Spart pro Anruf ~20–30 Sek. — der Lead hört
              eine professionell konsistente Nachricht und du gehst direkt zum nächsten Call.
            </p>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleVoicemailDrop}
              disabled={vmDropping || saving}
            >
              <Voicemail className="h-4 w-4 mr-2" />
              {vmDropping ? "Sende Voicemail-Drop…" : "Voicemail-Drop senden"}
            </Button>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>Abbrechen</Button>
          <Button onClick={save} disabled={!outcome || saving}>Speichern</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
