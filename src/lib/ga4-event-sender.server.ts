// Versendet GA4 Measurement Protocol Events aus der Queue.
// Mit konfigurierbarem Retry-Backoff je Org (analytics_ga4_settings).
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadAnalyticsKeys } from "@/lib/analytics-keys.server";

type QueueRow = {
  id: string;
  organization_id: string;
  deal_id: string | null;
  ga4_event_name: string;
  client_id: string | null;
  gclid: string | null;
  event_value: number | null;
  currency: string | null;
  event_params: Record<string, unknown> | null;
  attempts: number;
  test_mode: boolean | null;
};

type OrgSettings = {
  enabled: boolean;
  max_attempts: number;
  retry_backoff_seconds: number[];
};

const DEFAULT_SETTINGS: OrgSettings = {
  enabled: true,
  max_attempts: 5,
  retry_backoff_seconds: [60, 300, 900, 3600, 14400],
};

async function loadSettings(orgId: string): Promise<OrgSettings> {
  const { data } = await supabaseAdmin
    .from("analytics_ga4_settings")
    .select("enabled, max_attempts, retry_backoff_seconds")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!data) return DEFAULT_SETTINGS;
  return {
    enabled: data.enabled !== false,
    max_attempts: data.max_attempts ?? DEFAULT_SETTINGS.max_attempts,
    retry_backoff_seconds: (data.retry_backoff_seconds as number[]) ?? DEFAULT_SETTINGS.retry_backoff_seconds,
  };
}

function nextBackoffIso(attemptsAfterFailure: number, settings: OrgSettings): string {
  // attemptsAfterFailure is 1-based (1 = first failure)
  const idx = Math.min(attemptsAfterFailure - 1, settings.retry_backoff_seconds.length - 1);
  const seconds = settings.retry_backoff_seconds[Math.max(0, idx)] ?? 3600;
  return new Date(Date.now() + seconds * 1000).toISOString();
}

async function sendOne(measurementId: string, apiSecret: string, ev: QueueRow): Promise<{ ok: boolean; error?: string }> {
  const params: Record<string, unknown> = {
    ...(ev.event_params ?? {}),
    currency: ev.currency ?? "EUR",
  };
  if (ev.event_value != null) params.value = ev.event_value;
  if (ev.gclid) params.gclid = ev.gclid;
  if (ev.test_mode) params.debug_mode = 1;

  const body = {
    client_id: ev.client_id ?? `crm.${ev.deal_id ?? ev.id}`,
    events: [{ name: ev.ga4_event_name, params }],
  };

  try {
    // Test-Mode → Validation-Endpoint (kein Live-Event)
    const base = ev.test_mode
      ? "https://www.google-analytics.com/debug/mp/collect"
      : "https://www.google-analytics.com/mp/collect";
    const url = `${base}?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (ev.test_mode) {
      const payload = await resp.json().catch(() => ({} as Record<string, unknown>));
      const validations = (payload as { validationMessages?: Array<{ description?: string; validationCode?: string }> }).validationMessages ?? [];
      if (resp.ok && validations.length === 0) return { ok: true };
      return { ok: false, error: validations.map(v => `${v.validationCode}: ${v.description}`).join("; ") || `HTTP ${resp.status}` };
    }
    if (resp.status >= 200 && resp.status < 300) return { ok: true };
    const text = await resp.text().catch(() => "");
    return { ok: false, error: `HTTP ${resp.status}${text ? `: ${text.slice(0, 200)}` : ""}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function processGa4EventQueueForOrg(organizationId: string, limit = 25): Promise<{ processed: number; sent: number; failed: number; skipped: boolean }> {
  const settings = await loadSettings(organizationId);
  if (!settings.enabled) return { processed: 0, sent: 0, failed: 0, skipped: true };

  const keys = await loadAnalyticsKeys(organizationId, "ga4");
  const measurementId = keys["measurement_id"];
  const apiSecret = keys["api_secret"];
  if (!measurementId || !apiSecret) return { processed: 0, sent: 0, failed: 0, skipped: true };

  const nowIso = new Date().toISOString();
  const { data: pending } = await supabaseAdmin
    .from("analytics_ga4_event_queue")
    .select("id, organization_id, deal_id, ga4_event_name, client_id, gclid, event_value, currency, event_params, attempts, test_mode")
    .eq("organization_id", organizationId)
    .eq("status", "pending")
    .lt("attempts", settings.max_attempts)
    .or(`next_retry_at.is.null,next_retry_at.lte.${nowIso}`)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (!pending?.length) return { processed: 0, sent: 0, failed: 0, skipped: false };

  let sent = 0;
  let failed = 0;
  for (const ev of pending as QueueRow[]) {
    const res = await sendOne(measurementId, apiSecret, ev);
    const nextAttempts = (ev.attempts ?? 0) + 1;
    const ok = res.ok;
    const reachedMax = nextAttempts >= settings.max_attempts;
    await supabaseAdmin
      .from("analytics_ga4_event_queue")
      .update({
        status: ok ? "sent" : reachedMax ? "failed" : "pending",
        attempts: nextAttempts,
        last_attempt_at: new Date().toISOString(),
        next_retry_at: ok || reachedMax ? null : nextBackoffIso(nextAttempts, settings),
        error_message: ok ? null : res.error ?? "unknown",
      })
      .eq("id", ev.id);
    if (ok) sent++; else failed++;
  }
  return { processed: pending.length, sent, failed, skipped: false };
}

export async function processGa4EventQueueAll(perOrgLimit = 25): Promise<{ orgs: number; processed: number; sent: number; failed: number }> {
  const nowIso = new Date().toISOString();
  const { data: orgs } = await supabaseAdmin
    .from("analytics_ga4_event_queue")
    .select("organization_id")
    .eq("status", "pending")
    .or(`next_retry_at.is.null,next_retry_at.lte.${nowIso}`)
    .limit(500);
  const unique = Array.from(new Set((orgs ?? []).map((r: { organization_id: string }) => r.organization_id)));

  const totals = { orgs: 0, processed: 0, sent: 0, failed: 0 };
  for (const orgId of unique) {
    const r = await processGa4EventQueueForOrg(orgId, perOrgLimit);
    totals.orgs++;
    totals.processed += r.processed;
    totals.sent += r.sent;
    totals.failed += r.failed;
  }
  return totals;
}
