import { createFileRoute } from "@tanstack/react-router";
import { checkCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadAnalyticsKeys, type KeyMap } from "@/lib/analytics-keys.server";

// Processes pending entries in analytics_meta_conversion_queue.
// Reads pixel_id + access_token + (optional) test_event_code per organization
// from analytics_api_keys (platform = "facebook") and uploads via Meta CAPI.

async function loadOrgKeys(orgId: string): Promise<KeyMap> {
  return loadAnalyticsKeys(orgId, "facebook");
}

async function uploadOrg(orgId: string): Promise<{ uploaded: number; failed: number; skipped: number }> {
  const k = await loadOrgKeys(orgId);
  if (!k.pixel_id || !k.access_token) return { uploaded: 0, failed: 0, skipped: -1 };

  const { data: rows } = await supabaseAdmin
    .from("analytics_meta_conversion_queue")
    .select("id, deal_id, fbp, fbc, fbclid, email_sha256, phone_sha256, conversion_name, conversion_time, conversion_value")
    .eq("organization_id", orgId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);
  const queue = rows ?? [];
  if (queue.length === 0) return { uploaded: 0, failed: 0, skipped: 0 };

  const events = queue.map((q) => {
    const fbc = q.fbc ?? (q.fbclid ? `fb.1.${new Date(q.conversion_time).getTime()}.${q.fbclid}` : undefined);
    return {
      event_name: q.conversion_name || "Lead",
      event_time: Math.floor(new Date(q.conversion_time).getTime() / 1000),
      event_id: `lead_${q.deal_id ?? q.id}`,
      action_source: "website",
      user_data: {
        em: q.email_sha256 ? [q.email_sha256] : undefined,
        ph: q.phone_sha256 ? [q.phone_sha256] : undefined,
        fbp: q.fbp ?? undefined,
        fbc,
      },
      custom_data: {
        currency: "EUR",
        value: q.conversion_value ?? undefined,
        lead_id: q.deal_id ?? undefined,
      },
    };
  });

  const url = `https://graph.facebook.com/v19.0/${k.pixel_id}/events?access_token=${encodeURIComponent(k.access_token)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      data: events,
      ...(k.test_event_code ? { test_event_code: k.test_event_code } : {}),
    }),
  });
  const json: any = await res.json().catch(() => ({}));

  const now = new Date().toISOString();
  if (!res.ok || json.error) {
    const msg = `http_${res.status}: ${JSON.stringify(json).slice(0, 500)}`;
    await supabaseAdmin.from("analytics_meta_conversion_queue").update({
      status: "error", error_message: msg,
    }).in("id", queue.map((q) => q.id));
    return { uploaded: 0, failed: queue.length, skipped: 0 };
  }
  await supabaseAdmin.from("analytics_meta_conversion_queue").update({
    status: "uploaded", uploaded_at: now, error_message: null,
  }).in("id", queue.map((q) => q.id));
  return { uploaded: queue.length, failed: 0, skipped: 0 };
}

export const Route = createFileRoute("/api/public/hooks/meta-conversion-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;
        const { data: orgRows } = await supabaseAdmin
          .from("analytics_meta_conversion_queue")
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
            console.error("[meta-conv-upload] org failed", orgId, e);
            summary.push({ orgId, error: e?.message ?? String(e) });
          }
        }
        return Response.json({ ok: true, orgs: orgIds.length, summary });
      },
    },
  },
});
