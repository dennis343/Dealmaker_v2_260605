// Server-Functions: GA4-Mapping, Settings, Credentials, Queue-Monitoring,
// manueller Retry & Test-Trigger.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { encryptSecret } from "@/lib/mail-crypto.server";
import { loadAnalyticsKeys } from "@/lib/analytics-keys.server";
import { triggerGa4PipelineEvent } from "@/lib/ga4-pipeline-events.server";
import { processGa4EventQueueForOrg } from "@/lib/ga4-event-sender.server";

const GA4_EVENTS = [
  "generate_lead",
  "qualify_lead",
  "disqualify_lead",
  "working_lead",
  "close_convert_lead",
  "close_unconvert_lead",
] as const;

const requireMarketingAdmin = requirePermission("manage_system_settings");

const DEFAULT_SETTINGS = {
  enabled: true,
  property_id: null as string | null,
  max_attempts: 5,
  retry_backoff_seconds: [60, 300, 900, 3600, 14400] as number[],
};

/** Lädt Pipelines + Stages + Mapping + Settings + Credentials-Status. */
export const getGa4MappingOverview = createServerFn({ method: "GET" })
  .middleware([requireMarketingAdmin])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const orgId = (context as { organizationId: string }).organizationId;
    const [{ data: pipelines }, { data: stages }, { data: mappings }, { data: settingsRow }] = await Promise.all([
      supabase.from("pipelines").select("id, name").eq("organization_id", orgId).order("name"),
      supabase.from("pipeline_stages").select("id, pipeline_id, name, position, is_won_stage, is_lost_stage").eq("organization_id", orgId).order("position"),
      supabase.from("analytics_ga4_stage_mapping").select("*").eq("organization_id", orgId),
      supabase.from("analytics_ga4_settings").select("*").eq("organization_id", orgId).maybeSingle(),
    ]);

    const keys = await loadAnalyticsKeys(orgId, "ga4");
    const hasCredentials = Boolean(keys["measurement_id"] && keys["api_secret"]);

    return {
      pipelines: pipelines ?? [],
      stages: stages ?? [],
      mappings: mappings ?? [],
      events: GA4_EVENTS,
      hasCredentials,
      measurementId: keys["measurement_id"] ?? null,
      settings: settingsRow ?? { organization_id: orgId, ...DEFAULT_SETTINGS },
    };
  });

const upsertSchema = z.object({
  pipelineId: z.string().uuid().nullable(),
  stageId: z.string().uuid(),
  ga4EventName: z.enum(GA4_EVENTS),
  customEventName: z.string().min(1).max(40).regex(/^[a-zA-Z0-9_]+$/).nullable().optional(),
  valueField: z.string().max(64).nullable().optional(),
  currency: z.string().min(3).max(3).default("EUR"),
  sendToGa4: z.boolean().default(true),
  sendToGads: z.boolean().default(true),
});

export const upsertGa4Mapping = createServerFn({ method: "POST" })
  .middleware([requireMarketingAdmin])
  .inputValidator((d: unknown) => upsertSchema.parse(d))
  .handler(async ({ data, context }) => {
    const orgId = (context as { organizationId: string }).organizationId;
    const { error } = await supabaseAdmin.from("analytics_ga4_stage_mapping").upsert(
      {
        organization_id: orgId,
        pipeline_id: data.pipelineId,
        stage_id: data.stageId,
        ga4_event_name: data.ga4EventName,
        custom_event_name: data.customEventName ?? null,
        value_field: data.valueField ?? null,
        currency: data.currency,
        send_to_ga4: data.sendToGa4,
        send_to_gads: data.sendToGads,
      },
      { onConflict: "organization_id,stage_id" },
    );
    if (error) throw error;
    return { ok: true };
  });

export const deleteGa4Mapping = createServerFn({ method: "POST" })
  .middleware([requireMarketingAdmin])
  .inputValidator((d: unknown) => z.object({ stageId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = (context as { organizationId: string }).organizationId;
    const { error } = await supabaseAdmin
      .from("analytics_ga4_stage_mapping")
      .delete()
      .eq("organization_id", orgId)
      .eq("stage_id", data.stageId);
    if (error) throw error;
    return { ok: true };
  });

const credSchema = z.object({
  measurementId: z.string().regex(/^G-[A-Z0-9]{4,20}$/i, "Format G-XXXXXXXXXX erwartet"),
  apiSecret: z.string().min(8).max(200),
});

export const saveGa4Credentials = createServerFn({ method: "POST" })
  .middleware([requireMarketingAdmin])
  .inputValidator((d: unknown) => credSchema.parse(d))
  .handler(async ({ data, context }) => {
    const orgId = (context as { organizationId: string; userId: string }).organizationId;
    const userId = (context as { organizationId: string; userId: string }).userId;
    const measurementEnc = await encryptSecret(data.measurementId);
    const secretEnc = await encryptSecret(data.apiSecret);

    for (const [keyName, encrypted] of [
      ["measurement_id", measurementEnc],
      ["api_secret", secretEnc],
    ] as const) {
      const { data: existing } = await supabaseAdmin
        .from("analytics_api_keys")
        .select("id")
        .eq("organization_id", orgId)
        .eq("platform", "ga4")
        .eq("key_name", keyName)
        .maybeSingle();
      if (existing) {
        await supabaseAdmin
          .from("analytics_api_keys")
          .update({ key_value_encrypted: encrypted, active: true, updated_by: userId, updated_at: new Date().toISOString() })
          .eq("id", existing.id);
      } else {
        await supabaseAdmin.from("analytics_api_keys").insert({
          organization_id: orgId,
          platform: "ga4",
          key_name: keyName,
          key_value_encrypted: encrypted,
          active: true,
          updated_by: userId,
        });
      }
    }
    return { ok: true };
  });

/** Settings (Property-ID, Ein/Aus, Retry) speichern. */
const settingsSchema = z.object({
  propertyId: z.string().max(40).regex(/^[0-9]{6,15}$/, "GA4 Property-ID = numerisch, 6–15 Stellen").nullable().optional(),
  enabled: z.boolean(),
  maxAttempts: z.number().int().min(1).max(15),
  retryBackoffSeconds: z.array(z.number().int().min(10).max(86400)).min(1).max(10),
});

export const saveGa4Settings = createServerFn({ method: "POST" })
  .middleware([requireMarketingAdmin])
  .inputValidator((d: unknown) => settingsSchema.parse(d))
  .handler(async ({ data, context }) => {
    const orgId = (context as { organizationId: string; userId: string }).organizationId;
    const userId = (context as { organizationId: string; userId: string }).userId;
    const { error } = await supabaseAdmin.from("analytics_ga4_settings").upsert({
      organization_id: orgId,
      property_id: data.propertyId ?? null,
      enabled: data.enabled,
      max_attempts: data.maxAttempts,
      retry_backoff_seconds: data.retryBackoffSeconds,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "organization_id" });
    if (error) throw error;
    return { ok: true };
  });

/** Übersicht-Stats: by-status, byEvent, letzte Verarbeitung. */
export const getGa4QueueStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ days: z.number().int().min(1).max(365).default(30) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const sinceIso = new Date(Date.now() - data.days * 86400_000).toISOString();
    const { data: rows } = await supabase
      .from("analytics_ga4_event_queue")
      .select("ga4_event_name, status, last_attempt_at")
      .gte("created_at", sinceIso);

    const byEvent: Record<string, number> = {};
    let sent = 0, failed = 0, pending = 0, total = 0;
    let lastAttemptAt: string | null = null;
    for (const r of (rows ?? []) as Array<{ ga4_event_name: string; status: string; last_attempt_at: string | null }>) {
      total++;
      byEvent[r.ga4_event_name] = (byEvent[r.ga4_event_name] ?? 0) + 1;
      if (r.status === "sent") sent++;
      else if (r.status === "failed") failed++;
      else if (r.status === "pending") pending++;
      if (r.last_attempt_at && (!lastAttemptAt || r.last_attempt_at > lastAttemptAt)) {
        lastAttemptAt = r.last_attempt_at;
      }
    }
    return { total, sent, failed, pending, byEvent, days: data.days, lastAttemptAt };
  });

/** Detaillierte Queue-Einträge (letzte 100, sortiert nach Zeitpunkt). */
export const listGa4QueueEntries = createServerFn({ method: "GET" })
  .middleware([requireMarketingAdmin])
  .inputValidator((d: unknown) => z.object({
    status: z.enum(["all", "pending", "sent", "failed"]).default("all"),
    limit: z.number().int().min(1).max(200).default(50),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = (context as { organizationId: string }).organizationId;
    let q = supabaseAdmin
      .from("analytics_ga4_event_queue")
      .select("id, ga4_event_name, status, attempts, last_attempt_at, next_retry_at, error_message, event_value, currency, deal_id, test_mode, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.status !== "all") q = q.eq("status", data.status);
    const { data: rows, error } = await q;
    if (error) throw error;
    return { entries: rows ?? [] };
  });

/** Einen einzelnen Eintrag erneut zur Verarbeitung freigeben. */
export const retryGa4QueueEntry = createServerFn({ method: "POST" })
  .middleware([requireMarketingAdmin])
  .inputValidator((d: unknown) => z.object({ queueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = (context as { organizationId: string }).organizationId;
    const { error } = await supabaseAdmin
      .from("analytics_ga4_event_queue")
      .update({
        status: "pending",
        attempts: 0,
        next_retry_at: new Date().toISOString(),
        error_message: null,
      })
      .eq("id", data.queueId)
      .eq("organization_id", orgId);
    if (error) throw error;
    const result = await processGa4EventQueueForOrg(orgId, 5);
    return { ok: true, result };
  });

/** Alle fehlgeschlagenen Einträge erneut zur Verarbeitung freigeben. */
export const retryAllFailedGa4Events = createServerFn({ method: "POST" })
  .middleware([requireMarketingAdmin])
  .handler(async ({ context }) => {
    const orgId = (context as { organizationId: string }).organizationId;
    const { error, count } = await supabaseAdmin
      .from("analytics_ga4_event_queue")
      .update({
        status: "pending",
        attempts: 0,
        next_retry_at: new Date().toISOString(),
        error_message: null,
      }, { count: "exact" })
      .eq("organization_id", orgId)
      .eq("status", "failed");
    if (error) throw error;
    const result = await processGa4EventQueueForOrg(orgId, 50);
    return { ok: true, requeued: count ?? 0, result };
  });

/** Test-Trigger: simuliert einen Stage-Wechsel und verarbeitet das Event sofort. */
export const triggerGa4TestEvent = createServerFn({ method: "POST" })
  .middleware([requireMarketingAdmin])
  .inputValidator((d: unknown) => z.object({
    stageId: z.string().uuid(),
    dealId: z.string().uuid().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = (context as { organizationId: string }).organizationId;

    // Wenn kein Deal angegeben → einen beliebigen Deal der Org wählen, sonst Dummy-UUID nicht möglich (FK fehlt? nein, deal_id ist nullable in queue, aber pipeline-events sucht Deal)
    let dealId = data.dealId;
    if (!dealId) {
      const { data: anyDeal } = await supabaseAdmin
        .from("deals")
        .select("id")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!anyDeal) {
        return { ok: false, reason: "no_deal_available", message: "Keine Deals in dieser Organisation vorhanden — Test benötigt mindestens einen Deal." };
      }
      dealId = anyDeal.id;
    }

    const queued = await triggerGa4PipelineEvent({
      organizationId: orgId,
      dealId,
      stageId: data.stageId,
      testMode: true,
    });

    if (!queued.queued) {
      return { ok: false, reason: queued.reason, message: `Konnte nicht in Queue eingestellt werden: ${queued.reason}` };
    }

    const result = await processGa4EventQueueForOrg(orgId, 5);
    return { ok: true, queueId: queued.queueId, result };
  });
