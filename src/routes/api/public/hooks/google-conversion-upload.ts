import { createFileRoute } from "@tanstack/react-router";
import { checkCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadAnalyticsKeys, type KeyMap } from "@/lib/analytics-keys.server";

// Processes pending entries in analytics_google_conversion_queue.
// Reads OAuth + Ads-config per organization from analytics_api_keys
// (platform = "google_ads"), exchanges refresh_token → access_token and
// uploads via Google Ads REST API (uploadClickConversions).

async function loadOrgKeys(orgId: string): Promise<KeyMap> {
  return loadAnalyticsKeys(orgId, "google_ads");
}

async function getAccessToken(k: KeyMap): Promise<string> {
  const body = new URLSearchParams({
    client_id: k.oauth_client_id,
    client_secret: k.oauth_client_secret,
    refresh_token: k.oauth_refresh_token,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(`oauth_token_failed: ${res.status} ${JSON.stringify(json)}`);
  }
  return json.access_token as string;
}

function fmtAdsTime(iso: string): string {
  // "2025-05-11 12:34:56+00:00"
  const d = new Date(iso);
  const pad = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+00:00`;
}

async function uploadOrg(orgId: string): Promise<{ uploaded: number; failed: number; skipped: number }> {
  const k = await loadOrgKeys(orgId);
  const required = ["developer_token", "customer_id", "conversion_action_id", "oauth_client_id", "oauth_client_secret", "oauth_refresh_token"];
  const missing = required.filter((r) => !k[r]);
  if (missing.length) return { uploaded: 0, failed: 0, skipped: -1 };

  const customerId = k.customer_id.replace(/[^0-9]/g, "");
  const currency = (k.currency_code || "EUR").toUpperCase();

  const { data: rows } = await supabaseAdmin
    .from("analytics_google_conversion_queue")
    .select("id, gclid, gbraid, wbraid, conversion_time, conversion_value, conversion_name")
    .eq("organization_id", orgId)
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);
  const queue = rows ?? [];
  if (queue.length === 0) return { uploaded: 0, failed: 0, skipped: 0 };

  let access: string;
  try {
    access = await getAccessToken(k);
  } catch (e: any) {
    await supabaseAdmin.from("analytics_google_conversion_queue").update({
      status: "error",
      error_message: e?.message ?? String(e),
    }).in("id", queue.map((q) => q.id));
    return { uploaded: 0, failed: queue.length, skipped: 0 };
  }

  const conversions = queue.map((q) => {
    const c: any = {
      conversionAction: `customers/${customerId}/conversionActions/${k.conversion_action_id}`,
      conversionDateTime: fmtAdsTime(q.conversion_time),
      conversionValue: Number(q.conversion_value ?? 0),
      currencyCode: currency,
    };
    if (q.gclid) c.gclid = q.gclid;
    else if (q.gbraid) c.gbraid = q.gbraid;
    else if (q.wbraid) c.wbraid = q.wbraid;
    return c;
  });

  const headers: Record<string, string> = {
    Authorization: `Bearer ${access}`,
    "developer-token": k.developer_token,
    "Content-Type": "application/json",
  };
  if (k.login_customer_id) headers["login-customer-id"] = k.login_customer_id.replace(/[^0-9]/g, "");

  const url = `https://googleads.googleapis.com/v18/customers/${customerId}:uploadClickConversions`;
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ conversions, partialFailure: true, validateOnly: false }),
  });
  const json: any = await res.json().catch(() => ({}));

  if (!res.ok) {
    const msg = `http_${res.status}: ${JSON.stringify(json).slice(0, 500)}`;
    await supabaseAdmin.from("analytics_google_conversion_queue").update({
      status: "error", error_message: msg,
    }).in("id", queue.map((q) => q.id));
    return { uploaded: 0, failed: queue.length, skipped: 0 };
  }

  // partialFailure: results array index aligns with input; failures noted in partialFailureError
  const results: any[] = Array.isArray(json.results) ? json.results : [];
  const partial = json.partialFailureError;
  const failedIdx = new Set<number>();
  if (partial && Array.isArray(partial.details)) {
    for (const det of partial.details) {
      const errors = det?.errors ?? [];
      for (const err of errors) {
        const path = err?.location?.fieldPathElements ?? [];
        const op = path.find((p: any) => p.fieldName === "conversions");
        if (op && typeof op.index === "number") failedIdx.add(op.index);
      }
    }
  }

  const now = new Date().toISOString();
  let ok = 0, fail = 0;
  for (let i = 0; i < queue.length; i++) {
    const q = queue[i];
    if (failedIdx.has(i) || !results[i]) {
      fail++;
      await supabaseAdmin.from("analytics_google_conversion_queue").update({
        status: "error",
        error_message: partial ? JSON.stringify(partial.message ?? "partial_failure").slice(0, 500) : "no_result",
      }).eq("id", q.id);
    } else {
      ok++;
      await supabaseAdmin.from("analytics_google_conversion_queue").update({
        status: "uploaded",
        uploaded_at: now,
        error_message: null,
      }).eq("id", q.id);
    }
  }
  return { uploaded: ok, failed: fail, skipped: 0 };
}

export const Route = createFileRoute("/api/public/hooks/google-conversion-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;

        const { data: orgRows } = await supabaseAdmin
          .from("analytics_google_conversion_queue")
          .select("organization_id")
          .eq("status", "pending")
          .limit(1000);
        const orgIds = Array.from(new Set((orgRows ?? []).map((r) => r.organization_id as string)));
        if (orgIds.length === 0) return Response.json({ ok: true, processed: 0, orgs: 0 });

        const summary: any[] = [];
        for (const orgId of orgIds) {
          try {
            const r = await uploadOrg(orgId);
            summary.push({ orgId, ...r });
          } catch (e: any) {
            console.error("[google-conv-upload] org failed", orgId, e);
            summary.push({ orgId, error: e?.message ?? String(e) });
          }
        }
        return Response.json({ ok: true, orgs: orgIds.length, summary });
      },
    },
  },
});
