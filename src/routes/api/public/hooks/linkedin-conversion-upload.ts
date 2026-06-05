import { createFileRoute } from "@tanstack/react-router";
import { checkCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadAnalyticsKeys, type KeyMap } from "@/lib/analytics-keys.server";

// Processes pending entries in analytics_linkedin_conversion_queue.
// Reads access_token + conversion_urn per organization from analytics_api_keys
// (platform = "linkedin") and uploads via LinkedIn Conversions API:
//   POST https://api.linkedin.com/rest/conversionEvents

const LI_VERSION = "202405";

async function loadOrgKeys(orgId: string): Promise<KeyMap> {
  return loadAnalyticsKeys(orgId, "linkedin");
}

async function uploadOne(
  k: KeyMap,
  q: { id: string; li_fat_id: string | null; email_sha256: string | null; conversion_time: string; conversion_value: number | null },
): Promise<{ ok: boolean; error?: string }> {
  const userIds: { idType: string; idValue: string }[] = [];
  if (q.li_fat_id) userIds.push({ idType: "LINKEDIN_FIRST_PARTY_ADS_TRACKING_UUID", idValue: q.li_fat_id });
  if (q.email_sha256) userIds.push({ idType: "SHA256_EMAIL", idValue: q.email_sha256 });
  if (userIds.length === 0) return { ok: false, error: "no_user_ids" };

  const body: Record<string, unknown> = {
    conversion: k.conversion_urn,
    conversionHappenedAt: new Date(q.conversion_time).getTime(),
    user: { userIds },
  };
  if (q.conversion_value && Number(q.conversion_value) > 0) {
    body.conversionValue = {
      currencyCode: (k.currency_code || "EUR").toUpperCase(),
      amount: Number(q.conversion_value).toFixed(2),
    };
  }

  const res = await fetch("https://api.linkedin.com/rest/conversionEvents", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${k.access_token}`,
      "Content-Type": "application/json",
      "LinkedIn-Version": LI_VERSION,
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify(body),
  });
  if (res.status >= 200 && res.status < 300) return { ok: true };
  const txt = await res.text().catch(() => "");
  return { ok: false, error: `http_${res.status}: ${txt.slice(0, 400)}` };
}

async function uploadOrg(orgId: string): Promise<{ uploaded: number; failed: number; skipped: number }> {
  const k = await loadOrgKeys(orgId);
  if (!k.access_token || !k.conversion_urn) return { uploaded: 0, failed: 0, skipped: -1 };

  const { data: rows } = await supabaseAdmin
    .from("analytics_linkedin_conversion_queue")
    .select("id, li_fat_id, email_sha256, conversion_time, conversion_value")
    .eq("organization_id", orgId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(100);
  const queue = rows ?? [];
  if (queue.length === 0) return { uploaded: 0, failed: 0, skipped: 0 };

  let ok = 0, fail = 0;
  const now = new Date().toISOString();
  for (const q of queue) {
    const r = await uploadOne(k, q as any);
    if (r.ok) {
      ok++;
      await supabaseAdmin.from("analytics_linkedin_conversion_queue").update({
        status: "uploaded", uploaded_at: now, error_message: null,
      }).eq("id", q.id);
    } else {
      fail++;
      await supabaseAdmin.from("analytics_linkedin_conversion_queue").update({
        status: "error", error_message: (r.error ?? "unknown").slice(0, 500),
      }).eq("id", q.id);
    }
  }
  return { uploaded: ok, failed: fail, skipped: 0 };
}

export const Route = createFileRoute("/api/public/hooks/linkedin-conversion-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;

        const { data: orgRows } = await supabaseAdmin
          .from("analytics_linkedin_conversion_queue")
          .select("organization_id")
          .eq("status", "pending")
          .limit(1000);
        const orgIds = Array.from(new Set((orgRows ?? []).map((r) => r.organization_id as string)));
        if (orgIds.length === 0) return Response.json({ ok: true, processed: 0, orgs: 0 });

        const summary: Array<Record<string, unknown>> = [];
        for (const orgId of orgIds) {
          try {
            const r = await uploadOrg(orgId);
            summary.push({ orgId, ...r });
          } catch (e: any) {
            console.error("[linkedin-conv-upload] org failed", orgId, e);
            summary.push({ orgId, error: e?.message ?? String(e) });
          }
        }
        return Response.json({ ok: true, orgs: orgIds.length, summary });
      },
    },
  },
});
