import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// period: YYYY-MM-DD (daily) oder YYYY-MM (monatlich) – frei nutzbar
const RowSchema = z.object({
  period: z.string().min(7).max(10).regex(/^\d{4}-\d{2}(-\d{2})?$/),
  utm_source: z.string().min(1).max(255),
  utm_campaign: z.string().max(255).optional(),
  spend_eur: z.number().nonnegative().max(99_999_999),
  notes: z.string().max(1000).optional(),
});

const PayloadSchema = z.union([
  RowSchema,
  z.object({ rows: z.array(RowSchema).min(1).max(500) }),
]);

async function logRequest(orgId: string | null, clientId: string | null, status: number, payload: any, ok: boolean, err?: string) {
  await supabaseAdmin.from("api_requests").insert({
    organization_id: orgId, api_client_id: clientId,
    direction: "inbound" as any, endpoint: "/api/public/ad-spend", method: "POST",
    status_code: status, request_payload_sanitized: payload, success: ok, error_message: err ?? null,
  });
}

export const Route = createFileRoute("/api/public/ad-spend")({
  server: {
    handlers: {
      GET: async () => Response.json({
        ok: true,
        hint: "POST JSON with header 'Authorization: Bearer <api-key>'.",
        required_scope: "leads:write",
        description: "Upsert daily/monthly ad-spend per source/campaign. Body: {period,utm_source,utm_campaign?,spend_eur} OR {rows:[...]}",
        example: { period: "2026-05-11", utm_source: "google", utm_campaign: "brand", spend_eur: 124.50 },
      }),
      POST: async ({ request }) => {
        const apiKey = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "")
          || request.headers.get("x-api-key") || "";
        if (!apiKey || apiKey.length < 16) return new Response("Unauthorized", { status: 401 });

        const { data: verified, error: vErr } = await supabaseAdmin.rpc("verify_api_key", { _key: apiKey });
        if (vErr || !verified || (Array.isArray(verified) && verified.length === 0)) {
          return new Response("Unauthorized", { status: 401 });
        }
        const v = Array.isArray(verified) ? verified[0] : verified;
        const orgId = v.organization_id as string;
        const clientId = v.api_client_id as string;
        const scopes = (v.scopes ?? []) as string[];
        if (!scopes.includes("leads:write") && !scopes.includes("*")) {
          await logRequest(orgId, clientId, 403, null, false, "missing scope leads:write");
          return new Response("Forbidden", { status: 403 });
        }

        const { data: clientRow } = await supabaseAdmin
          .from("api_clients").select("rate_limit_per_minute").eq("id", clientId).maybeSingle();
        const limit = (clientRow as any)?.rate_limit_per_minute ?? 120;
        const { data: allowed } = await supabaseAdmin.rpc("api_rate_limit_check", { _client_id: clientId, _limit: limit });
        if (allowed === false) {
          await logRequest(orgId, clientId, 429, null, false, `rate limit ${limit}/min exceeded`);
          return new Response("Rate limit exceeded", { status: 429, headers: { "Retry-After": "60" } });
        }

        let body: unknown;
        try { body = await request.json(); }
        catch { await logRequest(orgId, clientId, 400, null, false, "invalid json"); return new Response("Invalid JSON", { status: 400 }); }

        const parsed = PayloadSchema.safeParse(body);
        if (!parsed.success) {
          await logRequest(orgId, clientId, 422, body, false, JSON.stringify(parsed.error.issues));
          return Response.json({ error: "validation", issues: parsed.error.issues }, { status: 422 });
        }
        const rows = "rows" in (parsed.data as any) ? (parsed.data as any).rows : [parsed.data];

        try {
          let upserted = 0;
          for (const r of rows) {
            // Manual upsert: COALESCE-based unique index can't be referenced via PostgREST onConflict.
            let matchQuery = supabaseAdmin.from("analytics_manual_spend")
              .select("id")
              .eq("organization_id", orgId)
              .eq("period", r.period)
              .eq("utm_source", r.utm_source);
            matchQuery = r.utm_campaign
              ? matchQuery.eq("utm_campaign", r.utm_campaign)
              : matchQuery.is("utm_campaign", null);
            const { data: match } = await matchQuery.limit(1).maybeSingle();

            if (match) {
              await supabaseAdmin.from("analytics_manual_spend")
                .update({ spend_eur: r.spend_eur, notes: r.notes ?? null })
                .eq("id", match.id);
            } else {
              await supabaseAdmin.from("analytics_manual_spend").insert({
                organization_id: orgId,
                period: r.period,
                utm_source: r.utm_source,
                utm_campaign: r.utm_campaign ?? null,
                spend_eur: r.spend_eur,
                notes: r.notes ?? null,
              });
            }
            upserted++;
          }

          await supabaseAdmin.from("api_clients").update({ last_used_at: new Date().toISOString() }).eq("id", clientId);
          await logRequest(orgId, clientId, 200, { count: rows.length }, true);
          return Response.json({ ok: true, upserted }, { status: 200 });
        } catch (e: any) {
          await logRequest(orgId, clientId, 500, { count: rows.length }, false, e?.message ?? String(e));
          console.error('[ad-spend] processing error', e);
          return new Response('Internal server error', { status: 500 });
        }
      },
    },
  },
});
