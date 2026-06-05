// Smart Dialing — best-call-time inference + next-attempt scheduling
// Reads from outreach_lead_call_times (last 10 reaches per deal) to find
// the most frequent (weekday, hour) bucket. Falls back to base time if
// confidence is too low or sample size is below the configured threshold.

import { supabase } from "@/integrations/supabase/client";

export type BestTime = { weekday: number; hour: number; confidence: number; samples: number };

// Outcome-specific retry rule. If `enabled` is false, no retry is scheduled
// for that outcome (contact goes to `not_reached` after first attempt).
export type RetryRule = { enabled: boolean; max_attempts: number; delay_hours: number };

// Outcomes that can trigger a retry. Other outcomes (termin_gebucht,
// kein_interesse, qualifiziert_uebergabe, falsche_nummer, sonstiges) are terminal.
export type RetryableOutcome = "mailbox" | "nicht_erreichbar" | "rueckruf";

export type OutreachOrgConfig = {
  retry_max: number;
  retry_delay_hours: number;
  best_time_start: string;
  best_time_end: string;
  skip_weekends: boolean;
  smart_dialing_enabled: boolean;
  smart_dialing_min_samples: number;
  no_show_grace_minutes: number;
  no_show_reactivation_hours: number;
  outcome_handover_notify: boolean;
  retry_rules: Record<RetryableOutcome, RetryRule>;
};

export const OUTREACH_DEFAULTS: OutreachOrgConfig = {
  retry_max: 3,
  retry_delay_hours: 24,
  best_time_start: "09:00",
  best_time_end: "18:00",
  skip_weekends: true,
  smart_dialing_enabled: true,
  smart_dialing_min_samples: 3,
  no_show_grace_minutes: 60,
  no_show_reactivation_hours: 24,
  outcome_handover_notify: true,
  retry_rules: {
    mailbox:          { enabled: true, max_attempts: 3, delay_hours: 4 },
    nicht_erreichbar: { enabled: true, max_attempts: 4, delay_hours: 24 },
    rueckruf:         { enabled: true, max_attempts: 2, delay_hours: 24 },
  },
};

export async function getOutreachConfig(orgId: string): Promise<OutreachOrgConfig> {
  const { data } = await supabase
    .from("settings")
    .select("value")
    .eq("organization_id", orgId)
    .eq("key", "outreach_config")
    .maybeSingle();
  const stored = (data?.value as Partial<OutreachOrgConfig>) ?? {};
  return {
    ...OUTREACH_DEFAULTS,
    ...stored,
    retry_rules: { ...OUTREACH_DEFAULTS.retry_rules, ...(stored.retry_rules ?? {}) },
  };
}

export async function getBestCallTime(dealId: string): Promise<BestTime | null> {
  const { data } = await supabase
    .from("outreach_lead_call_times")
    .select("weekday, hour")
    .eq("deal_id", dealId)
    .order("reached_at", { ascending: false })
    .limit(10);

  if (!data?.length) return null;

  const freq: Record<string, number> = {};
  for (const { weekday, hour } of data as { weekday: number; hour: number }[]) {
    const k = `${weekday}:${hour}`;
    freq[k] = (freq[k] || 0) + 1;
  }
  const sorted = Object.entries(freq).sort(([, a], [, b]) => b - a);
  const top = sorted[0];
  if (!top) return null;
  const [weekday, hour] = top[0].split(":").map(Number);
  return { weekday, hour, confidence: top[1] / data.length, samples: data.length };
}

export async function calculateNextAttempt(
  dealId: string,
  delayHours: number,
  windowStart = "09:00",
  windowEnd = "18:00",
  skipWeekends = true,
  opts?: { enabled?: boolean; minSamples?: number },
): Promise<Date> {
  const enabled = opts?.enabled ?? true;
  const minSamples = opts?.minSamples ?? 3;
  const baseTime = new Date(Date.now() + delayHours * 3_600_000);

  const [sh] = windowStart.split(":").map(Number);
  const [eh] = windowEnd.split(":").map(Number);

  const snap = (d: Date) => {
    if (d.getHours() < sh) d.setHours(sh, 0, 0, 0);
    if (d.getHours() >= eh) {
      d.setDate(d.getDate() + 1);
      d.setHours(sh, 0, 0, 0);
    }
    if (skipWeekends) {
      while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1);
    }
    return d;
  };

  if (!enabled) return snap(new Date(baseTime));

  const best = await getBestCallTime(dealId);
  if (!best || best.samples < minSamples || best.confidence < 0.4) {
    return snap(new Date(baseTime));
  }

  const next = new Date(baseTime);
  next.setHours(best.hour, 0, 0, 0);
  if (next < baseTime) next.setDate(next.getDate() + 1);
  if (best.confidence > 0.6) {
    while (next.getDay() !== best.weekday) next.setDate(next.getDate() + 1);
  }
  return snap(next);
}

// Helper for webhook handlers — record a successful reach.
export async function recordReach(
  organizationId: string,
  dealId: string,
  reachedAt: Date,
  viaFonio: boolean,
) {
  await supabase.from("outreach_lead_call_times").insert({
    organization_id: organizationId,
    deal_id: dealId,
    reached_at: reachedAt.toISOString(),
    weekday: reachedAt.getDay(),
    hour: reachedAt.getHours(),
    via_fonio: viaFonio,
  });
}
