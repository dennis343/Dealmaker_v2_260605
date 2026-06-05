import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// CAM Marketing Webhook
// Anwalt Homepage / n8n → POST mit Bearer-Token
// Token wird aus analytics_api_keys (platform=webhook, key_name=secret_token) verifiziert.

const PayloadSchema = z.object({
  // Identität
  firstName: z.string().max(120).optional(),
  lastName: z.string().max(120).optional(),
  email: z.string().email().max(320).optional(),
  phone: z.string().max(64).optional(),
  // Inhalt
  message: z.string().max(5000).optional(),
  subject: z.string().max(255).optional(),
  // Qualifizierung
  personType: z.enum(["privatperson", "selbständig", "selbstaendig", "unternehmen"]).optional(),
  debtRange: z.enum(["unter-80k", "80k-250k", "250k-750k", "750k-3m", "3m-6m", "ueber-6m"]).optional(),
  country: z.string().max(64).optional(),
  urgent: z.boolean().optional(),
  newsletter: z.boolean().optional(),
  privacy: z.boolean().optional(),
  type: z.string().max(64).optional(),
  form_type: z.string().max(64).optional(),
  // Quelle
  page: z.string().max(500).optional(),
  source: z.string().max(255).optional(),
  // UTM Standard
  utm_source: z.string().max(255).optional(),
  utm_medium: z.string().max(255).optional(),
  utm_campaign: z.string().max(255).optional(),
  utm_content: z.string().max(255).optional(),
  utm_term: z.string().max(255).optional(),
  // UTM Erweitert
  utm_id: z.string().max(255).optional(),
  utm_source_platform: z.string().max(255).optional(),
  utm_creative_format: z.string().max(255).optional(),
  utm_marketing_tactic: z.string().max(255).optional(),
  // Click IDs
  gclid: z.string().max(500).optional(),
  gbraid: z.string().max(500).optional(),
  wbraid: z.string().max(500).optional(),
  fbclid: z.string().max(500).optional(),
  msclkid: z.string().max(500).optional(),
  ttclid: z.string().max(500).optional(),
  li_fat_id: z.string().max(500).optional(),
  // Analytics
  ga_client_id: z.string().max(255).optional(),
  fbp: z.string().max(255).optional(),
  fbc: z.string().max(500).optional(),
  // Session
  landing_page: z.string().max(500).optional(),
  referrer: z.string().max(500).optional(),
  timestamp: z.string().datetime().optional(),
}).passthrough();

// Felder, die der Webhook 1:1 in DB-Spalten überträgt. Alles andere wird in
// raw_payload gespeichert und im Admin-Webhook-Log als „unverknüpft" markiert.
const KNOWN_KEYS = new Set<string>([
  "firstName","lastName","email","phone","message","subject",
  "personType","debtRange","country","urgent","newsletter","privacy","type","form_type",
  "page","source",
  "utm_source","utm_medium","utm_campaign","utm_content","utm_term",
  "utm_id","utm_source_platform","utm_creative_format","utm_marketing_tactic",
  "gclid","gbraid","wbraid","fbclid","msclkid","ttclid","li_fat_id",
  "ga_client_id","fbp","fbc",
  "landing_page","referrer","timestamp",
]);

const DEBT_TO_AMOUNT: Record<string, number> = {
  "unter-80k": 50000,
  "80k-250k": 165000,
  "250k-750k": 500000,
  "750k-3m": 1875000,
  "3m-6m": 4500000,
  "ueber-6m": 8000000,
};
const DEBT_SCORE: Record<string, { score: number; qualified: boolean }> = {
  "unter-80k": { score: 10, qualified: false },
  "80k-250k": { score: 40, qualified: true },
  "250k-750k": { score: 70, qualified: true },
  "750k-3m": { score: 85, qualified: true },
  "3m-6m": { score: 95, qualified: true },
  "ueber-6m": { score: 100, qualified: true },
};

function detectDevice(p: any): string {
  if (p.gbraid) return "ios";
  if (p.wbraid) return "web_to_app";
  if (p.gclid || p.fbclid || p.msclkid || p.ttclid) return "web";
  return "unknown";
}

async function sha256Hex(value?: string | null): Promise<string | undefined> {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  if (!v) return undefined;
  return createHash("sha256").update(v).digest("hex");
}

async function getKeys(orgId: string, platform: string): Promise<Record<string, string>> {
  const { loadAnalyticsKeys } = await import("@/lib/analytics-keys.server");
  return loadAnalyticsKeys(orgId, platform);
}

async function sendFacebookCAPI(orgId: string, dealId: string, p: any, score: number) {
  try {
    const k = await getKeys(orgId, "facebook");
    if (!k.pixel_id || !k.access_token) return;
    const fbc = p.fbc ?? (p.fbclid ? `fb.1.${Date.now()}.${p.fbclid}` : undefined);
    await fetch(`https://graph.facebook.com/v19.0/${k.pixel_id}/events?access_token=${k.access_token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [{
          event_name: "Lead",
          event_time: Math.floor(Date.now() / 1000),
          event_source_url: p.landing_page,
          action_source: "website",
          event_id: `lead_${dealId}`,
          user_data: {
            em: [await sha256Hex(p.email)].filter(Boolean),
            ph: [await sha256Hex(p.phone?.replace(/\D/g, ""))].filter(Boolean),
            fn: [await sha256Hex(p.firstName)].filter(Boolean),
            ln: [await sha256Hex(p.lastName)].filter(Boolean),
            fbp: p.fbp,
            fbc,
          },
          custom_data: {
            lead_id: dealId,
            lead_score: score,
            debt_range: p.debtRange,
            person_type: p.personType,
            urgent: !!p.urgent,
            currency: "EUR",
          },
        }],
        ...(k.test_event_code ? { test_event_code: k.test_event_code } : {}),
      }),
    });
  } catch (e) {
    console.error("[cam-webhook] FB CAPI failed", e);
  }
}

async function sendGA4Event(orgId: string, dealId: string, p: any, score: number) {
  try {
    const k = await getKeys(orgId, "ga4");
    if (!k.measurement_id || !k.api_secret) return;
    await fetch(`https://www.google-analytics.com/mp/collect?measurement_id=${k.measurement_id}&api_secret=${k.api_secret}`, {
      method: "POST",
      body: JSON.stringify({
        client_id: p.ga_client_id,
        events: [{
          name: "generate_lead",
          params: {
            lead_id: dealId,
            lead_score: score,
            debt_range: p.debtRange,
            person_type: p.personType,
            source: p.utm_source,
            medium: p.utm_medium,
            campaign: p.utm_campaign,
            campaign_id: p.utm_id,
          },
        }],
      }),
    });
  } catch (e) {
    console.error("[cam-webhook] GA4 failed", e);
  }
}

async function logWebhook(
  orgId: string | null,
  payloadType: string,
  body: any,
  status: "success" | "error",
  dealId?: string,
  errMsg?: string,
) {
  try {
    let unmapped: string[] = [];
    let note: string | null = null;
    if (body && typeof body === "object" && !Array.isArray(body)) {
      unmapped = Object.keys(body).filter((k) => !KNOWN_KEYS.has(k));
      if (unmapped.length > 0) {
        note =
          `${unmapped.length} Feld(er) wurden empfangen und persistent in raw_payload gespeichert, ` +
          `sind aber noch nicht mit einer Datenbank-Spalte verknüpft: ${unmapped.join(", ")}.`;
      }
    }
    await supabaseAdmin.from("analytics_webhook_log").insert({
      organization_id: orgId,
      payload_type: payloadType,
      deal_id: dealId ?? null,
      raw_payload: body,
      status,
      error_msg: errMsg ?? null,
      unmapped_fields: unmapped.length > 0 ? unmapped : null,
      note,
    });
  } catch {/* swallow */}
}

export const Route = createFileRoute("/api/public/cam-lead-webhook")({
  server: {
    handlers: {
      GET: async () => Response.json({
        ok: true,
        hint: "POST JSON with header 'Authorization: Bearer <secret_token>' (managed in /admin/marketing-integrations).",
      }),
      POST: async ({ request }) => {
        const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
        if (!token) return new Response("Unauthorized", { status: 401 });

        // Lookup secret in any org. Token is scoped per-org.
        const { findOrgByWebhookSecret } = await import("@/lib/analytics-keys.server");
        const orgId = await findOrgByWebhookSecret(token);
        if (!orgId) {
          await logWebhook(null, "unknown", { auth: "invalid_token" }, "error", undefined, "invalid_token");
          return new Response("Unauthorized", { status: 401 });
        }

        let body: any;
        try { body = await request.json(); }
        catch {
          await logWebhook(orgId, "unknown", null, "error", undefined, "invalid_json");
          return new Response("Invalid JSON", { status: 400 });
        }

        const parsed = PayloadSchema.safeParse(body);
        if (!parsed.success) {
          await logWebhook(orgId, "validation", body, "error", undefined, JSON.stringify(parsed.error.issues));
          return Response.json({ error: "validation", issues: parsed.error.issues }, { status: 422 });
        }
        const p = parsed.data as any;
        const isConsultation = !!p.personType;
        const payloadType = isConsultation ? "consultation" : "contact";

        try {
          // ── Contact dedupe (email > phone) ───────────────────────────
          const emailNorm = (p.email ?? "").trim().toLowerCase();
          const phoneNorm = (p.phone ?? "").replace(/[^0-9+]/g, "");

          let contactId: string | null = null;
          if (emailNorm) {
            const { data: ex } = await supabaseAdmin.from("contacts")
              .select("id").eq("organization_id", orgId)
              .eq("email_normalized", emailNorm).is("deleted_at", null).maybeSingle();
            contactId = ex?.id ?? null;
          }
          if (!contactId && phoneNorm) {
            const { data: ex } = await supabaseAdmin.from("contacts")
              .select("id").eq("organization_id", orgId)
              .eq("normalized_phone", phoneNorm).is("deleted_at", null).maybeSingle();
            contactId = ex?.id ?? null;
          }
          if (!contactId) {
            const { data: ins, error } = await supabaseAdmin.from("contacts").insert({
              organization_id: orgId,
              first_name: p.firstName ?? null,
              last_name: p.lastName ?? null,
              email: p.email ?? null,
              phone: phoneNorm || null,
              normalized_phone: phoneNorm || null,
              country: p.country ?? null,
              consent_status: p.privacy ? "given" : null,
              consent_timestamp: p.privacy ? new Date().toISOString() : null,
              first_landing_page: p.landing_page ?? p.page ?? null,
              first_referrer: p.referrer ?? null,
              first_utm_source: p.utm_source ?? null,
              first_utm_medium: p.utm_medium ?? null,
              first_utm_campaign: p.utm_campaign ?? null,
              first_utm_content: p.utm_content ?? null,
              first_utm_term: p.utm_term ?? null,
              first_gclid: p.gclid ?? null,
              first_fbclid: p.fbclid ?? null,
            }).select("id").single();
            if (error) throw error;
            contactId = ins.id;
          }

          // ── Score ───────────────────────────────────────────────────
          const qual = (p.debtRange && DEBT_SCORE[p.debtRange]) || { score: 30, qualified: false };
          const leadScore = Math.min(qual.score + (p.urgent ? 15 : 0), 100);
          const funnelStage = qual.qualified ? "lead" : "unqualified";
          const debtAmount = p.debtRange ? DEBT_TO_AMOUNT[p.debtRange] : null;

          // ── Pipeline / Stage 1 ──────────────────────────────────────
          const { data: stage } = await supabaseAdmin.from("pipeline_stages")
            .select("id, pipeline_id").eq("organization_id", orgId).eq("position", 1).limit(1).maybeSingle();

          // ── Lead Source (api_push fallback) ─────────────────────────
          const { data: src } = await supabaseAdmin.from("lead_sources")
            .select("id").eq("organization_id", orgId).eq("type", "api_push" as any).limit(1).maybeSingle();

          // ── Deal anlegen / mergen ───────────────────────────────────
          const title = [p.firstName, p.lastName].filter(Boolean).join(" ").trim()
            || p.email || p.phone || "CAM Lead";

          // Dedupe: existing deal for same contact within last 10 minutes? -> enrich instead of insert
          const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
          const { data: recent } = await supabaseAdmin.from("deals")
            .select("id, title, debt_amount, debt_country, free_text, urgency_level, debt_range, person_type, subject, lead_type, form_type, source_page, source_domain, lead_score")
            .eq("organization_id", orgId).eq("contact_id", contactId!)
            .is("deleted_at", null)
            .gte("created_at", tenMinAgo)
            .order("created_at", { ascending: false }).limit(1).maybeSingle();

          let dealId: string;
          if (recent) {
            const patch: Record<string, any> = {};
            if ((!recent.title || /^\S+@\S+$/.test(recent.title)) && title && !/^\S+@\S+$/.test(title)) patch.title = title;
            if (recent.debt_amount == null && debtAmount != null) patch.debt_amount = debtAmount;
            if (!recent.debt_country && p.country) patch.debt_country = p.country;
            if (!recent.free_text && p.message) patch.free_text = p.message;
            if ((!recent.urgency_level || recent.urgency_level === "medium") && p.urgent) patch.urgency_level = "high";
            if (!recent.debt_range && p.debtRange) patch.debt_range = p.debtRange;
            if (!recent.person_type && p.personType) patch.person_type = p.personType;
            if (!recent.subject && p.subject) patch.subject = p.subject;
            if (!recent.lead_type) patch.lead_type = isConsultation ? "consultation" : "contact";
            if (!recent.form_type && p.form_type) patch.form_type = p.form_type;
            if (!recent.source_page && p.page) patch.source_page = p.page;
            if (!recent.source_domain && p.source) patch.source_domain = p.source;
            if ((recent.lead_score ?? 0) < leadScore) {
              patch.lead_score = leadScore;
              patch.qualified = qual.qualified;
            }
            patch.newsletter = !!p.newsletter;
            patch.urgent = !!p.urgent;
            if (Object.keys(patch).length > 0) {
              await (supabaseAdmin.from("deals") as any).update(patch).eq("id", recent.id);
            }
            dealId = recent.id;
          } else {
            const { data: deal, error: dealErr } = await supabaseAdmin.from("deals").insert({
              organization_id: orgId,
              contact_id: contactId!,
              title,
              pipeline_id: stage?.pipeline_id,
              stage_id: stage?.id,
              lead_source_id: src?.id ?? null,
              debt_amount: debtAmount,
              debt_country: p.country ?? null,
              free_text: p.message ?? null,
              urgency_level: p.urgent ? "high" : "medium",
              // CAM Marketing Felder
              debt_range: p.debtRange ?? null,
              person_type: p.personType ?? null,
              subject: p.subject ?? null,
              lead_type: isConsultation ? "consultation" : "contact",
              form_type: p.form_type ?? null,
              source_page: p.page ?? null,
              source_domain: p.source ?? null,
              newsletter: !!p.newsletter,
              urgent: !!p.urgent,
              qualified: qual.qualified,
              lead_score: leadScore,
            }).select("id").single();
            if (dealErr) throw dealErr;
            dealId = deal.id as string;
          }

          // ── Touchpoint speichern ────────────────────────────────────
          await supabaseAdmin.from("analytics_lead_touchpoints").insert({
            organization_id: orgId,
            deal_id: dealId,
            contact_id: contactId,
            utm_source: p.utm_source ?? null,
            utm_medium: p.utm_medium ?? null,
            utm_campaign: p.utm_campaign ?? null,
            utm_content: p.utm_content ?? null,
            utm_term: p.utm_term ?? null,
            utm_id: p.utm_id ?? null,
            utm_source_platform: p.utm_source_platform ?? null,
            utm_creative_format: p.utm_creative_format ?? null,
            utm_marketing_tactic: p.utm_marketing_tactic ?? null,
            gclid: p.gclid ?? null,
            gbraid: p.gbraid ?? null,
            wbraid: p.wbraid ?? null,
            fbclid: p.fbclid ?? null,
            msclkid: p.msclkid ?? null,
            ttclid: p.ttclid ?? null,
            li_fat_id: p.li_fat_id ?? null,
            ga_client_id: p.ga_client_id ?? null,
            fbp: p.fbp ?? null,
            fbc: p.fbc ?? (p.fbclid ? `fb.1.${Date.now()}.${p.fbclid}` : null),
            landing_page: p.landing_page ?? p.page ?? null,
            referrer: p.referrer ?? null,
            device_type: detectDevice(p),
            funnel_stage: funnelStage,
            occurred_at: p.timestamp ?? new Date().toISOString(),
          });

          // ── Outbound (parallel, non-blocking auf Errors) ────────────
          const convTime = p.timestamp ?? new Date().toISOString();
          const emailHash = await sha256Hex(p.email);
          const phoneHash = await sha256Hex(p.phone?.replace(/\D/g, ""));
          const jobs: Promise<any>[] = [];
          if (p.fbp || p.fbc || p.fbclid) {
            jobs.push(sendFacebookCAPI(orgId, dealId, p, leadScore));
            // Persist to Meta queue too (so failed live posts can be retried by cron).
            jobs.push((async () => {
              await supabaseAdmin.from("analytics_meta_conversion_queue").insert({
                organization_id: orgId,
                deal_id: dealId,
                fbp: p.fbp ?? null,
                fbc: p.fbc ?? null,
                fbclid: p.fbclid ?? null,
                email_sha256: emailHash ?? null,
                phone_sha256: phoneHash ?? null,
                conversion_time: convTime,
                status: "pending",
              });
            })());
          }
          if (p.gclid || p.gbraid || p.wbraid) {
            jobs.push((async () => {
              await supabaseAdmin.from("analytics_google_conversion_queue").insert({
                organization_id: orgId,
                deal_id: dealId,
                gclid: p.gclid ?? null,
                gbraid: p.gbraid ?? null,
                wbraid: p.wbraid ?? null,
                conversion_time: convTime,
                status: "pending",
              });
            })());
          }
          if (p.ttclid) {
            jobs.push((async () => {
              await supabaseAdmin.from("analytics_tiktok_conversion_queue").insert({
                organization_id: orgId,
                deal_id: dealId,
                ttclid: p.ttclid ?? null,
                email_sha256: emailHash ?? null,
                phone_sha256: phoneHash ?? null,
                conversion_time: convTime,
                status: "pending",
              });
            })());
          }
          if (p.li_fat_id) {
            jobs.push((async () => {
              await supabaseAdmin.from("analytics_linkedin_conversion_queue").insert({
                organization_id: orgId,
                deal_id: dealId,
                li_fat_id: p.li_fat_id ?? null,
                email_sha256: emailHash ?? null,
                conversion_time: convTime,
                status: "pending",
              });
            })());
          }
          if (p.ga_client_id) jobs.push(sendGA4Event(orgId, dealId, p, leadScore));
          await Promise.allSettled(jobs);

          await logWebhook(orgId, payloadType, body, "success", dealId);
          return Response.json({ success: true, deal_id: dealId, lead_score: leadScore }, { status: 200 });
        } catch (e: any) {
          console.error("[cam-webhook] processing error", e);
          await logWebhook(orgId, payloadType, body, "error", undefined, e?.message ?? String(e));
          return new Response("Internal server error", { status: 500 });
        }
      },
    },
  },
});
