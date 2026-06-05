import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { decryptSecret } from "@/lib/mail-crypto.server";

const ORG_SLUG = "anwalt";

function normalizePhone(p?: string | null) {
  return (p ?? "").replace(/[^0-9+]/g, "");
}
function normalizeEmail(e?: string | null) {
  return (e ?? "").trim().toLowerCase();
}

async function findOrCreateContact(orgId: string, invitee: any) {
  const email = normalizeEmail(invitee?.email);
  const phone = normalizePhone(invitee?.text_reminder_number ?? invitee?.questions_and_answers?.find((q: any) => /telefon|phone/i.test(q.question))?.answer);
  const fullName = invitee?.name ?? `${invitee?.first_name ?? ""} ${invitee?.last_name ?? ""}`.trim();

  if (email) {
    const { data } = await supabaseAdmin.from("contacts")
      .select("id").eq("organization_id", orgId).eq("email_normalized", email).is("deleted_at", null).maybeSingle();
    if (data) return { id: data.id, created: false };
  }
  if (phone) {
    const { data } = await supabaseAdmin.from("contacts")
      .select("id").eq("organization_id", orgId).eq("normalized_phone", phone).is("deleted_at", null).maybeSingle();
    if (data) return { id: data.id, created: false };
  }
  const { data: ins, error } = await supabaseAdmin.from("contacts").insert({
    organization_id: orgId,
    full_name: fullName || email || "Calendly-Lead",
    first_name: invitee?.first_name ?? null,
    last_name: invitee?.last_name ?? null,
    email: invitee?.email ?? null,
    phone: phone || null,
  }).select("id").single();
  if (error) throw error;
  return { id: ins.id, created: true };
}

async function findOrCreateDeal(orgId: string, contactId: string, eventName: string, ownerUserId: string | null) {
  const { data: existing } = await supabaseAdmin.from("deals")
    .select("id").eq("organization_id", orgId).eq("contact_id", contactId).is("deleted_at", null)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (existing) return existing.id;

  const { data: stage } = await supabaseAdmin.from("pipeline_stages")
    .select("id, pipeline_id").eq("organization_id", orgId).eq("position", 1).maybeSingle();

  const { data: src } = await supabaseAdmin.from("lead_sources")
    .select("id").eq("organization_id", orgId).eq("type", "calendly" as any).maybeSingle();

  const { data: ins, error } = await supabaseAdmin.from("deals").insert({
    organization_id: orgId,
    contact_id: contactId,
    title: eventName,
    pipeline_id: stage?.pipeline_id,
    stage_id: stage?.id,
    lead_source_id: src?.id ?? null,
    assigned_setter_id: ownerUserId,
    calendly_owner_user_id: ownerUserId,
  } as any).select("id").single();
  if (error) throw error;
  return ins.id;
}

async function updateModuleStatus(orgId: string, healthy: boolean, message?: string) {
  await supabaseAdmin.from("module_status").upsert({
    organization_id: orgId,
    module_key: "calendly",
    module_name: "Calendly",
    status: (healthy ? "healthy" : "critical") as any,
    last_event_at: new Date().toISOString(),
    last_error_at: healthy ? null : new Date().toISOString(),
    last_error_message: healthy ? null : (message ?? null),
    enabled: true,
  }, { onConflict: "organization_id,module_key" } as any);
}

export const Route = createFileRoute("/api/public/calendly-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.text();
        const sigHeader = request.headers.get("calendly-webhook-signature");

        // Resolve org + signing key + owning user.
        // Priority: parse payload to find subscription URI -> user_calendly_integrations -> calendly_integrations (org fallback)
        const { data: orgRow } = await supabaseAdmin.from("organizations").select("id").eq("slug", ORG_SLUG).single();
        let secret: string | null = null;
        let ownerUserId: string | null = null;

        // Parse early (without full validation) to find webhook subscription
        let earlyPayload: any = null;
        try { earlyPayload = JSON.parse(body); } catch { /* handled later */ }
        const subUri: string | undefined = earlyPayload?.payload?.webhook?.uri
          ?? earlyPayload?.webhook?.uri
          ?? earlyPayload?.payload?.webhook_subscription?.uri;

        if (subUri) {
          const { data: userIntg } = await supabaseAdmin.from("user_calendly_integrations")
            .select("user_id, webhook_signing_key_encrypted").eq("webhook_subscription_uri", subUri).maybeSingle();
          const ui = userIntg as any;
          if (ui) {
            secret = await decryptSecret(ui.webhook_signing_key_encrypted);
            ownerUserId = ui.user_id;
          }
        }
        if (!secret && orgRow) {
          const { data: integ } = await supabaseAdmin.from("calendly_integrations")
            .select("webhook_signing_key_encrypted").eq("organization_id", orgRow.id).maybeSingle();
          secret = await decryptSecret((integ as any)?.webhook_signing_key_encrypted ?? null);
        }
        if (!secret) secret = process.env.CALENDLY_WEBHOOK_SIGNING_KEY ?? null;

        // SECURITY: hard fail-closed — never accept unsigned/unverifiable webhooks.
        if (!secret) {
          try {
            if (orgRow) await updateModuleStatus(orgRow.id, false, "Calendly webhook signing key not configured");
          } catch { /* ignore */ }
          console.warn('[calendly-webhook] rejected: no signing key configured');
          return new Response("Webhook not configured", { status: 503 });
        }
        if (!sigHeader) {
          return new Response("Missing signature", { status: 401 });
        }
        // Calendly format: t=timestamp,v1=signature
        const parts = Object.fromEntries(sigHeader.split(",").map((p) => p.split("=")));
        const t = parts["t"]; const v1 = parts["v1"];
        if (!t || !v1) {
          return new Response("Malformed signature", { status: 401 });
        }
        const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
        try {
          const a = Buffer.from(v1);
          const b = Buffer.from(expected);
          if (a.length !== b.length || !timingSafeEqual(a, b)) {
            return new Response("Invalid signature", { status: 401 });
          }
        } catch {
          return new Response("Invalid signature", { status: 401 });
        }

        let payload: any;
        try { payload = JSON.parse(body); } catch { return new Response("Invalid JSON", { status: 400 }); }

        const event = payload?.event as string | undefined; // invitee.created | invitee.canceled
        const p = payload?.payload ?? {};
        const eventUri: string | undefined = p?.event ?? p?.scheduled_event?.uri;
        const inviteeUri: string | undefined = p?.uri;
        const invitee = p; // Calendly v2 invitee payload is at root of payload
        const eventName: string = p?.scheduled_event?.name ?? p?.event_type?.name ?? "Calendly-Termin";
        const startTime: string | undefined = p?.scheduled_event?.start_time ?? p?.start_time;
        const endTime: string | undefined = p?.scheduled_event?.end_time ?? p?.end_time;
        const qaList = Array.isArray(p?.questions_and_answers) ? p.questions_and_answers : null;
        const cancelReason: string | null = p?.cancellation?.reason ?? p?.cancel_reason ?? null;
        const cancelerType: string | null = p?.cancellation?.canceler_type ?? null;

        try {
          const { data: org } = await supabaseAdmin.from("organizations").select("id").eq("slug", ORG_SLUG).single();
          if (!org) return new Response("Org missing", { status: 500 });

          const { id: contactId } = await findOrCreateContact(org.id, invitee);
          const dealId = await findOrCreateDeal(org.id, contactId, eventName, ownerUserId);

          const isCanceled = event === "invitee.canceled" || p?.status === "canceled";
          const status = isCanceled ? "canceled" : "active";

          // Idempotent upsert by event+invitee uri
          const { data: existing } = await supabaseAdmin.from("calendly_events")
            .select("id").eq("organization_id", org.id)
            .eq("calendly_event_uri", eventUri ?? "")
            .eq("invitee_uri", inviteeUri ?? "").maybeSingle();

          if (existing) {
            await (supabaseAdmin.from("calendly_events") as any).update({
              status, end_time: endTime ?? null, start_time: startTime ?? null,
              raw_payload: payload, matched_status: "matched" as any,
              case_id: dealId, contact_id: contactId,
              questions_and_answers: qaList,
              cancel_reason: cancelReason,
              cancel_canceler_type: cancelerType,
            }).eq("id", existing.id);
          } else {
            await (supabaseAdmin.from("calendly_events") as any).insert({
              organization_id: org.id,
              calendly_event_uri: eventUri ?? null,
              invitee_uri: inviteeUri ?? null,
              event_name: eventName,
              invitee_name: invitee?.name ?? null,
              invitee_email: invitee?.email ?? null,
              start_time: startTime ?? null, end_time: endTime ?? null,
              status, raw_payload: payload,
              matched_status: "matched" as any,
              case_id: dealId, contact_id: contactId,
              questions_and_answers: qaList,
              cancel_reason: cancelReason,
              cancel_canceler_type: cancelerType,
            });
          }

          // Update deal: appointment counters + calendly fields
          if (!isCanceled) {
            const { data: cur } = await supabaseAdmin.from("deals").select("appointment_count").eq("id", dealId).single();
            await supabaseAdmin.from("deals").update({
              calendly_event_status: status,
              calendly_event_start: startTime ?? null,
              appointment_count: (cur?.appointment_count ?? 0) + 1,
            }).eq("id", dealId);

            // Auto-task for the appointment
            await supabaseAdmin.from("tasks").insert({
              organization_id: org.id,
              case_id: dealId,
              contact_id: contactId,
              title: `Erstberatung: ${invitee?.name ?? invitee?.email ?? ""}`.trim(),
              description: `Calendly-Termin "${eventName}"${startTime ? ` am ${new Date(startTime).toLocaleString("de-DE")}` : ""}`,
              due_at: startTime ?? null,
              type: "appointment" as any,
              priority: "high" as any,
            });
          } else {
            await supabaseAdmin.from("deals").update({
              calendly_event_status: "canceled",
            }).eq("id", dealId);
          }

          await updateModuleStatus(org.id, true);
          return Response.json({ ok: true, deal_id: dealId, contact_id: contactId });
        } catch (e: any) {
          try {
            const { data: org } = await supabaseAdmin.from("organizations").select("id").eq("slug", ORG_SLUG).single();
            if (org) await updateModuleStatus(org.id, false, e?.message ?? String(e));
          } catch { /* ignore */ }
          console.error('[calendly-webhook] processing error', e);
          return new Response('Internal server error', { status: 500 });
        }
      },
      GET: async () => Response.json({ ok: true, hint: "POST Calendly events here." }),
    },
  },
});
