import { createFileRoute } from "@tanstack/react-router";
import { checkCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Marketing-Alerts Cron:
// Inserts/updates one open alert per (organization_id, kind) when conditions are met,
// and auto-resolves alerts when conditions clear. Runs from pg_cron every 15 min.
//
// Kinds:
//   webhook_errors_high      — > 5 webhook errors in last hour
//   conversion_queue_stuck   — pending entries older than 6h in any conversion queue
//   no_leads_24h             — addon active but zero touchpoints in last 24h

const HOUR = 60 * 60 * 1000;
const SIX_HOURS_AGO = () => new Date(Date.now() - 6 * HOUR).toISOString();
const ONE_HOUR_AGO = () => new Date(Date.now() - HOUR).toISOString();
const ONE_DAY_AGO = () => new Date(Date.now() - 24 * HOUR).toISOString();

async function upsertOpenAlert(orgId: string, kind: string, severity: string, message: string, payload: any) {
  // Try insert; ignore unique-conflict (one open alert per kind).
  const { error } = await supabaseAdmin
    .from("analytics_alerts")
    .insert({ organization_id: orgId, kind, severity, message, payload })
    .select()
    .maybeSingle();
  if (error && !String(error.message ?? "").includes("duplicate key")) {
    console.error("[alerts] insert failed", kind, orgId, error);
  }
}

async function autoResolve(orgId: string, kind: string) {
  await supabaseAdmin
    .from("analytics_alerts")
    .update({ resolved_at: new Date().toISOString() })
    .eq("organization_id", orgId)
    .eq("kind", kind)
    .is("resolved_at", null);
}

async function checkOrg(orgId: string) {
  // 1) webhook errors high
  const { count: errCount } = await supabaseAdmin
    .from("analytics_webhook_log")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", orgId)
    .eq("status", "error")
    .gte("received_at", ONE_HOUR_AGO());
  if ((errCount ?? 0) > 5) {
    await upsertOpenAlert(orgId, "webhook_errors_high", "error",
      `${errCount} Webhook-Fehler in der letzten Stunde`, { count: errCount });
  } else {
    await autoResolve(orgId, "webhook_errors_high");
  }

  // 2) stuck conversion queues (any of google/linkedin/meta/tiktok)
  const tables = [
    "analytics_google_conversion_queue",
    "analytics_linkedin_conversion_queue",
    "analytics_meta_conversion_queue",
    "analytics_tiktok_conversion_queue",
  ];
  let stuck = 0;
  const breakdown: Record<string, number> = {};
  for (const t of tables) {
    const { count } = await supabaseAdmin
      .from(t as any)
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "pending")
      .lt("created_at", SIX_HOURS_AGO());
    breakdown[t] = count ?? 0;
    stuck += count ?? 0;
  }
  if (stuck > 0) {
    await upsertOpenAlert(orgId, "conversion_queue_stuck", "warning",
      `${stuck} Conversion-Uploads hängen seit > 6h in der Warteschlange`, breakdown);
  } else {
    await autoResolve(orgId, "conversion_queue_stuck");
  }

  // 3) no leads in 24h (only if addon active)
  const { data: addon } = await supabaseAdmin
    .from("organization_addons")
    .select("status")
    .eq("organization_id", orgId)
    .eq("addon_key", "marketing_analytics")
    .maybeSingle();
  if (addon?.status === "active") {
    const { count: tpCount } = await supabaseAdmin
      .from("analytics_lead_touchpoints")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .gte("occurred_at", ONE_DAY_AGO());
    if ((tpCount ?? 0) === 0) {
      await upsertOpenAlert(orgId, "no_leads_24h", "warning",
        "Keine Lead-Touchpoints in den letzten 24 Stunden", {});
    } else {
      await autoResolve(orgId, "no_leads_24h");
    }
  }
}

export const Route = createFileRoute("/api/public/hooks/marketing-alerts-check")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;
        // Orgs with addon active OR with any recent webhook activity.
        const { data: orgs } = await supabaseAdmin
          .from("organization_addons")
          .select("organization_id")
          .eq("addon_key", "marketing_analytics")
          .neq("status", "cancelled");
        const orgIds = Array.from(new Set((orgs ?? []).map((r) => r.organization_id as string)));
        for (const orgId of orgIds) {
          try { await checkOrg(orgId); } catch (e) { console.error("[alerts] org failed", orgId, e); }
        }
        return Response.json({ ok: true, orgs: orgIds.length });
      },
    },
  },
});
