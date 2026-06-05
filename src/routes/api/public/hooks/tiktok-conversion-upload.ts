import { createFileRoute } from "@tanstack/react-router";
import { checkCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadAnalyticsKeys, type KeyMap } from "@/lib/analytics-keys.server";

// Processes pending entries in analytics_tiktok_conversion_queue.
// Reads access_token + pixel_code (event_source_id) per organization
// from analytics_api_keys (platform = "tiktok") and uploads via TikTok Events API v1.3:
//   POST https://business-api.tiktok.com/open_api/v1.3/event/track/

async function loadOrgKeys(orgId: string): Promise<KeyMap> {
  return loadAnalyticsKeys(orgId, "tiktok");
}

async function uploadOrg(orgId: string): Promise<{ uploaded: number; failed: number; skipped: number }> {
  const k = await loadOrgKeys(orgId);
  if (!k.access_token || !k.pixel_code) return { uploaded: 0, failed: 0, skipped: -1 };

  const { data: rows } = await supabaseAdmin
    .from("analytics_tiktok_conversion_queue")
    .select("id, deal_id, ttclid, email_sha256, phone_sha256, conversion_name, conversion_time, conversion_value")
    .eq("organization_id", orgId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);
  const queue = rows ?? [];
  if (queue.length === 0) return { uploaded: 0, failed: 0, skipped: 0 };

  const data_payload = queue.map((q) => ({
    event: q.conversion_name || "Lead",
    event_time: Math.floor(new Date(q.conversion_time).getTime() / 1000),
    event_id: `lead_${q.deal_id ?? q.id}`,
    user: {
      email: q.email_sha256 ? [q.email_sha256] : undefined,
      phone: q.phone_sha256 ? [q.phone_sha256] : undefined,
      ttclid: q.ttclid ?? undefined,
    },
    properties: {
      currency: "EUR",
      value: q.conversion_value ?? undefined,
      content_name: "Lead",
    },
  }));

  const res = await fetch("https://business-api.tiktok.com/open_api/v1.3/event/track/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Access-Token": k.access_token,
    },
    body: JSON.stringify({
      event_source: "web",
      event_source_id: k.pixel_code,
      ...(k.test_event_code ? { test_event_code: k.test_event_code } : {}),
      data: data_payload,
    }),
  });
  const json: any = await res.json().catch(() => ({}));
  const now = new Date().toISOString();
  if (!res.ok || (typeof json.code === "number" && json.code !== 0)) {
    const msg = `http_${res.status} code_${json.code}: ${JSON.stringify(json).slice(0, 500)}`;
    await supabaseAdmin.from("analytics_tiktok_conversion_queue").update({
      status: "error", error_message: msg,
    }).in("id", queue.map((q) => q.id));
    return { uploaded: 0, failed: queue.length, skipped: 0 };
  }
  await supabaseAdmin.from("analytics_tiktok_conversion_queue").update({
    status: "uploaded", uploaded_at: now, error_message: null,
  }).in("id", queue.map((q) => q.id));
  return { uploaded: queue.length, failed: 0, skipped: 0 };
}

export const Route = createFileRoute("/api/public/hooks/tiktok-conversion-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;
        const { data: orgRows } = await supabaseAdmin
          .from("analytics_tiktok_conversion_queue")
          .select("organization_id")
          .eq("status", "pending")
          .limit(1000);
        const orgIds = Array.from(new Set((orgRows ?? []).map((r) => r.organization_id as string)));
        if (orgIds.length === 0) return Response.json({ ok: true, processed: 0, orgs: 0 });

        const summary: any[] = [];
        for (const orgId of orgIds) {
          try {
            summary.push({ orgId, ...(await uploadOrg(orgId)) });
          } catch (e: any) {
            console.error("[tiktok-conv-upload] org failed", orgId, e);
            summary.push({ orgId, error: e?.message ?? String(e) });
          }
        }
        return Response.json({ ok: true, orgs: orgIds.length, summary });
      },
    },
  },
});
