import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const PayloadSchema = z.object({
  // Optional bindings
  deal_id: z.string().uuid().optional(),
  contact_email: z.string().email().max(320).optional(),
  contact_phone: z.string().max(64).optional(),

  // UTM
  utm_source: z.string().max(255).optional(),
  utm_medium: z.string().max(255).optional(),
  utm_campaign: z.string().max(255).optional(),
  utm_content: z.string().max(255).optional(),
  utm_term: z.string().max(255).optional(),
  utm_id: z.string().max(255).optional(),
  utm_source_platform: z.string().max(255).optional(),
  utm_creative_format: z.string().max(255).optional(),
  utm_marketing_tactic: z.string().max(255).optional(),

  // Click IDs
  gclid: z.string().max(512).optional(),
  gbraid: z.string().max(512).optional(),
  wbraid: z.string().max(512).optional(),
  fbclid: z.string().max(512).optional(),
  msclkid: z.string().max(512).optional(),
  ttclid: z.string().max(512).optional(),
  li_fat_id: z.string().max(512).optional(),

  // Identifiers
  ga_client_id: z.string().max(255).optional(),
  fbp: z.string().max(255).optional(),
  fbc: z.string().max(512).optional(),

  landing_page: z.string().max(2000).optional(),
  referrer: z.string().max(2000).optional(),
  device_type: z.enum(["desktop", "mobile", "tablet", "other"]).optional(),
  funnel_stage: z.string().max(64).optional(),
  occurred_at: z.string().datetime().optional(),
});

function normalizeEmail(e?: string | null) { return (e ?? "").trim().toLowerCase(); }
function normalizePhone(p?: string | null) { return (p ?? "").replace(/[^0-9+]/g, ""); }

async function logRequest(orgId: string | null, clientId: string | null, status: number, payload: any, ok: boolean, err?: string) {
  await supabaseAdmin.from("api_requests").insert({
    organization_id: orgId, api_client_id: clientId,
    direction: "inbound" as any, endpoint: "/api/public/touchpoint", method: "POST",
    status_code: status, request_payload_sanitized: payload, success: ok, error_message: err ?? null,
  });
}

export const Route = createFileRoute("/api/public/touchpoint")({
  server: {
    handlers: {
      GET: async () => Response.json({
        ok: true,
        hint: "POST JSON with header 'Authorization: Bearer <api-key>' or 'x-api-key'.",
        required_scope: "leads:write",
        description: "Insert a marketing-attribution touchpoint (UTM / click IDs / device).",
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
        const d = parsed.data;

        try {
          // Resolve contact / deal binding (optional)
          let contactId: string | null = null;
          let dealId: string | null = d.deal_id ?? null;

          if (!dealId) {
            const email = normalizeEmail(d.contact_email);
            const phone = normalizePhone(d.contact_phone);
            if (email) {
              const { data: ex } = await supabaseAdmin.from("contacts").select("id")
                .eq("organization_id", orgId).eq("email_normalized", email).is("deleted_at", null).maybeSingle();
              contactId = ex?.id ?? null;
            }
            if (!contactId && phone) {
              const { data: ex } = await supabaseAdmin.from("contacts").select("id")
                .eq("organization_id", orgId).eq("normalized_phone", phone).is("deleted_at", null).maybeSingle();
              contactId = ex?.id ?? null;
            }
            if (contactId) {
              const { data: latestDeal } = await supabaseAdmin.from("deals").select("id")
                .eq("organization_id", orgId).eq("contact_id", contactId).is("deleted_at", null)
                .order("created_at", { ascending: false }).limit(1).maybeSingle();
              dealId = latestDeal?.id ?? null;
            }
          } else {
            const { data: dealRow } = await supabaseAdmin.from("deals").select("contact_id, organization_id")
              .eq("id", dealId).maybeSingle();
            if (!dealRow || dealRow.organization_id !== orgId) {
              await logRequest(orgId, clientId, 404, d, false, "deal not found in org");
              return new Response("Deal not found", { status: 404 });
            }
            contactId = (dealRow as any).contact_id;
          }

          const { data: ins, error } = await supabaseAdmin.from("analytics_lead_touchpoints").insert({
            organization_id: orgId,
            deal_id: dealId,
            contact_id: contactId,
            utm_source: d.utm_source ?? null,
            utm_medium: d.utm_medium ?? null,
            utm_campaign: d.utm_campaign ?? null,
            utm_content: d.utm_content ?? null,
            utm_term: d.utm_term ?? null,
            utm_id: d.utm_id ?? null,
            utm_source_platform: d.utm_source_platform ?? null,
            utm_creative_format: d.utm_creative_format ?? null,
            utm_marketing_tactic: d.utm_marketing_tactic ?? null,
            gclid: d.gclid ?? null,
            gbraid: d.gbraid ?? null,
            wbraid: d.wbraid ?? null,
            fbclid: d.fbclid ?? null,
            msclkid: d.msclkid ?? null,
            ttclid: d.ttclid ?? null,
            li_fat_id: d.li_fat_id ?? null,
            ga_client_id: d.ga_client_id ?? null,
            fbp: d.fbp ?? null,
            fbc: d.fbc ?? null,
            landing_page: d.landing_page ?? null,
            referrer: d.referrer ?? null,
            device_type: d.device_type ?? null,
            funnel_stage: d.funnel_stage ?? "lead",
            occurred_at: d.occurred_at ?? new Date().toISOString(),
          }).select("id").single();
          if (error) throw error;

          await supabaseAdmin.from("api_clients").update({ last_used_at: new Date().toISOString() }).eq("id", clientId);
          await logRequest(orgId, clientId, 201, d, true);
          return Response.json({ ok: true, touchpoint_id: ins.id, deal_id: dealId, contact_id: contactId }, { status: 201 });
        } catch (e: any) {
          await logRequest(orgId, clientId, 500, d, false, e?.message ?? String(e));
          console.error('[touchpoint] processing error', e);
          return new Response('Internal server error', { status: 500 });
        }
      },
    },
  },
});
