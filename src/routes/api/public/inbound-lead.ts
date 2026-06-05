import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const PayloadSchema = z.object({
  source: z.string().min(1).max(64).optional(),
  email: z.string().email().max(320).optional(),
  phone: z.string().max(64).optional(),
  first_name: z.string().max(120).optional(),
  last_name: z.string().max(120).optional(),
  full_name: z.string().max(240).optional(),
  country: z.string().max(64).optional(),
  city: z.string().max(120).optional(),
  debt_amount: z.number().nonnegative().optional(),
  debt_country: z.string().max(8).optional(),
  occasion: z.string().max(500).optional(),
  free_text: z.string().max(5000).optional(),
  urgency_level: z.enum(["low", "medium", "high", "critical"]).optional(),
  utm: z.record(z.string(), z.string().max(255)).optional(),
  consent: z.object({
    given: z.boolean(),
    text: z.string().max(2000).optional(),
    timestamp: z.string().datetime().optional(),
  }).optional(),
}).refine((d) => d.email || d.phone, { message: "email or phone required" });

function normalizePhone(p?: string | null) { return (p ?? "").replace(/[^0-9+]/g, ""); }
function normalizeEmail(e?: string | null) { return (e ?? "").trim().toLowerCase(); }

async function logRequest(orgId: string | null, clientId: string | null, status: number, payload: any, ok: boolean, err?: string) {
  await supabaseAdmin.from("api_requests").insert({
    organization_id: orgId, api_client_id: clientId,
    direction: "inbound" as any, endpoint: "/api/public/inbound-lead", method: "POST",
    status_code: status, request_payload_sanitized: payload, success: ok, error_message: err ?? null,
  });
}

export const Route = createFileRoute("/api/public/inbound-lead")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "")
          || request.headers.get("x-api-key") || "";

        if (!apiKey || apiKey.length < 16) {
          return new Response("Unauthorized", { status: 401 });
        }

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

        // Rate limit (per minute, per client)
        const { data: clientRow } = await supabaseAdmin
          .from("api_clients").select("rate_limit_per_minute").eq("id", clientId).maybeSingle();
        const limit = (clientRow as any)?.rate_limit_per_minute ?? 120;
        const { data: allowed } = await supabaseAdmin.rpc("api_rate_limit_check", {
          _client_id: clientId, _limit: limit,
        });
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
          const email = normalizeEmail(d.email);
          const phone = normalizePhone(d.phone);

          // dedupe contact
          let contactId: string | null = null;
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
          if (!contactId) {
            const { data: ins, error } = await supabaseAdmin.from("contacts").insert({
              organization_id: orgId,
              first_name: d.first_name ?? null, last_name: d.last_name ?? null,
              email: d.email ?? null, phone: phone || null, normalized_phone: phone || null,
              country: d.country ?? null, city: d.city ?? null,
              consent_status: d.consent?.given ? "given" : null,
              consent_text: d.consent?.text ?? null,
              consent_timestamp: d.consent?.timestamp ?? null,
              first_utm_source: d.utm?.utm_source ?? null,
              first_utm_medium: d.utm?.utm_medium ?? null,
              first_utm_campaign: d.utm?.utm_campaign ?? null,
              first_utm_content: d.utm?.utm_content ?? null,
              first_utm_term: d.utm?.utm_term ?? null,
            }).select("id").single();
            if (error) throw error;
            contactId = ins.id;
          }

          // pipeline + stage NEU (position 1)
          const { data: stage } = await supabaseAdmin.from("pipeline_stages")
            .select("id, pipeline_id").eq("organization_id", orgId).eq("position", 1).limit(1).maybeSingle();

          // lead source: prefer 'api_push', else by name
          const { data: src } = await supabaseAdmin.from("lead_sources")
            .select("id").eq("organization_id", orgId).eq("type", "api_push" as any).limit(1).maybeSingle();

          // Dedupe: existing deal for same contact within last 10 minutes? -> enrich instead of insert
          const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
          const { data: recent } = await supabaseAdmin.from("deals")
            .select("id, title, occasion, debt_amount, debt_country, free_text, urgency_level")
            .eq("organization_id", orgId).eq("contact_id", contactId!)
            .is("deleted_at", null)
            .gte("created_at", tenMinAgo)
            .order("created_at", { ascending: false }).limit(1).maybeSingle();

          let deal: { id: string };
          if (recent) {
            // Only fill empty fields — never overwrite richer existing data
            const patch: Record<string, any> = {};
            const newTitle = d.full_name ?? null;
            if (newTitle && (!recent.title || /^\S+@\S+$/.test(recent.title))) patch.title = newTitle;
            if (!recent.occasion && d.occasion) patch.occasion = d.occasion;
            if (recent.debt_amount == null && d.debt_amount != null) patch.debt_amount = d.debt_amount;
            if (!recent.debt_country && d.debt_country) patch.debt_country = d.debt_country;
            if (!recent.free_text && d.free_text) patch.free_text = d.free_text;
            if ((!recent.urgency_level || recent.urgency_level === "medium") && d.urgency_level && d.urgency_level !== "medium") {
              patch.urgency_level = d.urgency_level;
            }
            if (Object.keys(patch).length > 0) {
              await (supabaseAdmin.from("deals") as any).update(patch).eq("id", recent.id);
            }
            deal = { id: recent.id };
          } else {
            const { data: ins, error: dealErr } = await supabaseAdmin.from("deals").insert({
              organization_id: orgId, contact_id: contactId!,
              title: d.full_name ?? d.email ?? d.phone ?? "Inbound Lead",
              pipeline_id: stage?.pipeline_id, stage_id: stage?.id,
              lead_source_id: src?.id ?? null,
              occasion: d.occasion ?? undefined,
              debt_amount: d.debt_amount ?? null, debt_country: d.debt_country ?? null,
              free_text: d.free_text ?? null, urgency_level: d.urgency_level ?? "medium",
            }).select("id").single();
            if (dealErr) throw dealErr;
            deal = ins;
          }

          // module status
          await supabaseAdmin.from("module_status").upsert({
            organization_id: orgId, module_key: "inbound_api", module_name: "Inbound API",
            status: "healthy" as any, last_event_at: new Date().toISOString(), enabled: true,
          }, { onConflict: "organization_id,module_key" } as any);

          // last_used_at
          await supabaseAdmin.from("api_clients").update({ last_used_at: new Date().toISOString() }).eq("id", clientId);

          await logRequest(orgId, clientId, 201, d, true);
          return Response.json({ ok: true, deal_id: deal.id, contact_id: contactId }, { status: 201 });
        } catch (e: any) {
          await logRequest(orgId, clientId, 500, d, false, e?.message ?? String(e));
          await supabaseAdmin.from("module_status").upsert({
            organization_id: orgId, module_key: "inbound_api", module_name: "Inbound API",
            status: "critical" as any, last_error_at: new Date().toISOString(),
            last_error_message: e?.message ?? String(e), enabled: true,
          }, { onConflict: "organization_id,module_key" } as any);
          console.error('[inbound-lead] processing error', e);
          return new Response('Internal server error', { status: 500 });
        }
      },
      GET: async () => Response.json({
        ok: true,
        hint: "POST JSON with header 'Authorization: Bearer <api-key>' or 'x-api-key'.",
        required_scope: "leads:write",
      }),
    },
  },
});
