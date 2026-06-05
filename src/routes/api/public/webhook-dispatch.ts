import { createFileRoute } from "@tanstack/react-router";
import { createHmac } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { safeFetch } from "@/lib/ssrf-guard";


const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 25;
const TIMEOUT_MS = 10_000;

function backoffSeconds(attempt: number) {
  // 30s, 2m, 8m, 32m, 2h
  return Math.min(2 ** attempt * 15, 7200);
}

async function deliver(d: any) {
  const ep = d.webhook_endpoints;
  if (!ep) return { ok: false, status: 0, error: "endpoint missing" };
  const ts = Math.floor(Date.now() / 1000).toString();
  const bodyStr = JSON.stringify({ event: d.event_type, payload: d.payload, delivery_id: d.id, timestamp: ts });
  const sig = ep.secret_hash
    ? createHmac("sha256", ep.secret_hash).update(`${ts}.${bodyStr}`).digest("hex")
    : "";

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let targetUrl: URL;
    try {
      targetUrl = new URL(ep.target_url);
    } catch {
      return { ok: false, status: 0, error: "invalid target_url" };
    }
    const { response: res } = await safeFetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Anwalt-Event": d.event_type,
        "X-Anwalt-Delivery": d.id,
        "X-Anwalt-Signature": sig ? `t=${ts},v1=${sig}` : "",
      },
      body: bodyStr,
      signal: ctrl.signal,
    });
    const text = await res.text().catch(() => "");
    return { ok: res.ok, status: res.status, body: text.slice(0, 2000) };
  } catch (e: any) {
    return { ok: false, status: 0, error: e?.message ?? String(e) };
  } finally {
    clearTimeout(t);
  }

}

export const Route = createFileRoute("/api/public/webhook-dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Auth: require CRON_SECRET via x-cron-key header (server-side secret only).
        // Also allow service role bearer for manual operator invocation.
        const cronKey = process.env.CRON_SECRET;
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        const provided = request.headers.get("x-cron-key") || "";
        const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
        const ok =
          (cronKey && provided === cronKey) ||
          (serviceKey && bearer === serviceKey);
        if (!ok) {
          return new Response("Unauthorized", { status: 401 });
        }

        const { data: pending, error } = await supabaseAdmin
          .from("webhook_deliveries")
          .select("id, event_type, payload, attempt_count, organization_id, webhook_endpoint_id, webhook_endpoints:webhook_endpoint_id(target_url, secret_hash, is_active)")
          .in("status", ["pending", "retrying"])
          .lte("next_retry_at", new Date().toISOString())
          .order("created_at", { ascending: true })
          .limit(BATCH_SIZE);
        if (error) return new Response(`db: ${error.message}`, { status: 500 });

        let processed = 0, succeeded = 0, failed = 0;

        for (const d of pending ?? []) {
          if (!(d as any).webhook_endpoints?.is_active) {
            await supabaseAdmin.from("webhook_deliveries").update({
              status: "failed" as any, error_message: "endpoint inactive", last_attempt_at: new Date().toISOString(),
            }).eq("id", d.id);
            continue;
          }
          processed++;
          const result = await deliver(d);
          const attempt = (d.attempt_count ?? 0) + 1;
          if (result.ok) {
            succeeded++;
            await supabaseAdmin.from("webhook_deliveries").update({
              status: "success" as any, attempt_count: attempt, last_attempt_at: new Date().toISOString(),
              response_status: result.status, response_body_sanitized: result.body ?? null, error_message: null, next_retry_at: null,
            }).eq("id", d.id);
          } else if (attempt >= MAX_ATTEMPTS) {
            failed++;
            await supabaseAdmin.from("webhook_deliveries").update({
              status: "failed" as any, attempt_count: attempt, last_attempt_at: new Date().toISOString(),
              response_status: result.status, error_message: result.error ?? `HTTP ${result.status}`, next_retry_at: null,
            }).eq("id", d.id);
          } else {
            failed++;
            const next = new Date(Date.now() + backoffSeconds(attempt) * 1000).toISOString();
            await supabaseAdmin.from("webhook_deliveries").update({
              status: "retrying" as any, attempt_count: attempt, last_attempt_at: new Date().toISOString(),
              response_status: result.status, error_message: result.error ?? `HTTP ${result.status}`, next_retry_at: next,
            }).eq("id", d.id);
          }
        }

        // module_status — pick first org with deliveries
        const orgIds = Array.from(new Set((pending ?? []).map((d: any) => d.organization_id))).filter(Boolean);
        for (const orgId of orgIds) {
          await supabaseAdmin.from("module_status").upsert({
            organization_id: orgId, module_key: "outbound_webhooks", module_name: "Outbound Webhooks",
            status: (failed > 0 && succeeded === 0 ? "warning" : "healthy") as any,
            last_event_at: new Date().toISOString(), enabled: true,
          }, { onConflict: "organization_id,module_key" } as any);
        }

        return Response.json({ ok: true, processed, succeeded, failed });
      },
      GET: async () => Response.json({ ok: true, hint: "POST with header x-cron-key to dispatch pending webhook deliveries." }),
    },
  },
});
