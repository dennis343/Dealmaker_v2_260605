// Triggert ein GA4-Pipeline-Event, wenn ein Deal in eine neue Phase wechselt.
// Non-blocking — Fehler dürfen die Automation nicht stoppen.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type TriggerParams = {
  organizationId: string;
  dealId: string;
  stageId: string;
  previousStageId?: string | null;
  testMode?: boolean;
};

export async function triggerGa4PipelineEvent(params: TriggerParams): Promise<{ queued: boolean; reason?: string; queueId?: string }> {
  const sb = supabaseAdmin;

  // 0. Org-Settings: enabled?
  const { data: settings } = await sb
    .from("analytics_ga4_settings")
    .select("enabled")
    .eq("organization_id", params.organizationId)
    .maybeSingle();
  if (settings && settings.enabled === false) {
    return { queued: false, reason: "ga4_disabled_for_org" };
  }

  // 1. Mapping
  const { data: mapping } = await sb
    .from("analytics_ga4_stage_mapping")
    .select("*")
    .eq("organization_id", params.organizationId)
    .eq("stage_id", params.stageId)
    .eq("send_to_ga4", true)
    .maybeSingle();

  if (!mapping) return { queued: false, reason: "no_mapping" };

  // 2. Deal
  const { data: deal } = await sb
    .from("deals")
    .select("id, title, organization_id, debt_amount")
    .eq("id", params.dealId)
    .maybeSingle();

  if (!deal) return { queued: false, reason: "deal_not_found" };

  // 3. Touchpoint
  const { data: touchpoint } = await sb
    .from("analytics_lead_touchpoints")
    .select("gclid, ga_client_id")
    .eq("deal_id", params.dealId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  // 4. Value
  let eventValue: number | null = null;
  if (mapping.value_field) {
    const raw = (deal as Record<string, unknown>)[mapping.value_field];
    const num = typeof raw === "number" ? raw : raw ? parseFloat(String(raw)) : NaN;
    eventValue = Number.isFinite(num) ? num : null;
  }

  // 5. Event name: custom override beats default
  const eventName = (mapping as { custom_event_name?: string | null }).custom_event_name?.trim() || mapping.ga4_event_name;

  // 6. Insert queue row
  const { data: inserted, error } = await sb.from("analytics_ga4_event_queue").insert({
    organization_id: params.organizationId,
    deal_id: params.dealId,
    ga4_event_name: eventName,
    client_id: touchpoint?.ga_client_id ?? null,
    gclid: touchpoint?.gclid ?? null,
    event_value: eventValue,
    currency: mapping.currency ?? "EUR",
    event_params: {
      deal_title: deal.title ?? "",
      stage_id: params.stageId,
      previous_stage_id: params.previousStageId ?? null,
      source: "dealmaker_crm",
      test_mode: !!params.testMode,
    },
    status: "pending",
    next_retry_at: new Date().toISOString(),
    test_mode: !!params.testMode,
  }).select("id").maybeSingle();

  if (error) return { queued: false, reason: error.message };
  return { queued: true, queueId: inserted?.id };
}
