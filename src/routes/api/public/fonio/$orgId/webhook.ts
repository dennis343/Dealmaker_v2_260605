// Public webhook endpoint for Fonio.ai (v3.1) call events.
// Path: /api/public/fonio/$orgId/webhook
// Security: HMAC-SHA256 of raw body using FONIO_WEBHOOK_SECRET.
//   Header: X-Fonio-Signature: <hex>
import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { phoneVariants, phoneSuffix } from "@/lib/phone-match";

const MAX_BODY = 256 * 1024;

function safeEq(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function normalize(p?: string | null) {
  return (p ?? "").replace(/[^\d+]/g, "");
}

async function findContact(orgId: string, phone: string) {
  if (!phone) return { contact_id: null as string | null, deal_id: null as string | null };
  const variants = phoneVariants(phone);
  let contact: { id: string } | null = null;
  if (variants.length) {
    const { data } = await supabaseAdmin.from("contacts")
      .select("id").eq("organization_id", orgId)
      .in("normalized_phone", variants)
      .is("deleted_at", null).limit(1).maybeSingle();
    contact = data ?? null;
  }
  if (!contact) {
    const suffix = phoneSuffix(phone, 9);
    if (suffix.length >= 7) {
      const { data } = await supabaseAdmin.from("contacts")
        .select("id").eq("organization_id", orgId)
        .ilike("normalized_phone", `%${suffix}`)
        .is("deleted_at", null).limit(1).maybeSingle();
      contact = data ?? null;
    }
  }
  if (!contact) return { contact_id: null, deal_id: null };
  const { data: deal } = await supabaseAdmin.from("deals")
    .select("id").eq("organization_id", orgId).eq("contact_id", contact.id)
    .is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return { contact_id: contact.id, deal_id: deal?.id ?? null };
}

export const Route = createFileRoute("/api/public/fonio/$orgId/webhook")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const orgId = params.orgId;
        const body = await request.text();
        if (body.length > MAX_BODY) return new Response("payload too large", { status: 413 });

        const secret = process.env.FONIO_WEBHOOK_SECRET;
        if (!secret) return new Response("server misconfigured", { status: 500 });

        const sig = request.headers.get("x-fonio-signature") ?? "";
        const expected = createHmac("sha256", secret).update(body).digest("hex");
        if (!sig || !safeEq(sig.toLowerCase(), expected.toLowerCase())) {
          return new Response("invalid signature", { status: 401 });
        }

        let payload: any = {};
        try { payload = body ? JSON.parse(body) : {}; } catch { /* keep empty */ }

        const event = String(payload.event ?? payload.type ?? "").toLowerCase();
        const call = payload.call ?? payload.data ?? payload;
        const direction = String(call.direction ?? "outbound").startsWith("in") ? "inbound" : "outbound";
        const from_number = normalize(call.from ?? call.from_number ?? call.caller);
        const to_number = normalize(call.to ?? call.to_number ?? call.callee);
        const phone = direction === "inbound" ? from_number : to_number;
        const link = await findContact(orgId, phone);

        const status = (() => {
          if (event.includes("voicemail")) return "voicemail";
          if (event.includes("end") || event.includes("complet")) return "ended";
          if (event.includes("answer")) return "answered";
          if (event.includes("ring") || event.includes("start")) return "ringing";
          return String(call.status ?? event ?? "received");
        })();

        const externalId = String(call.id ?? call.call_id ?? payload.id ?? "");

        const row: any = {
          organization_id: orgId,
          external_call_id: externalId || null,
          direction,
          status,
          from_number: from_number || null,
          to_number: to_number || null,
          duration_seconds: typeof call.duration === "number" ? call.duration : null,
          is_voicemail: event.includes("voicemail") || Boolean(call.is_voicemail),
          transcript: call.transcript ?? null,
          summary: call.summary ?? null,
          audio_url: call.audio_url ?? call.recording_url ?? null,
          contact_id: link.contact_id,
          deal_id: link.deal_id,
          raw_payload: payload,
          started_at: call.started_at ?? null,
          ended_at: call.ended_at ?? null,
        };

        if (externalId) {
          const { data: existing } = await supabaseAdmin.from("fonio_call_logs")
            .select("id").eq("organization_id", orgId).eq("external_call_id", externalId).maybeSingle();
          if (existing) {
            await supabaseAdmin.from("fonio_call_logs").update(row).eq("id", existing.id);
            return Response.json({ ok: true, id: existing.id, updated: true });
          }
        }
        const { data: ins, error } = await supabaseAdmin.from("fonio_call_logs").insert(row).select("id").single();
        if (error) return new Response(error.message, { status: 500 });
        const logId = ins.id;

        // Record reach for Smart Dialing — when a Fonio call was actually answered.
        const wasAnswered =
          status === "answered" ||
          (status === "ended" && typeof call.duration === "number" && call.duration >= 5 && !row.is_voicemail);
        if (wasAnswered && link.deal_id) {
          const reachedAt = call.started_at ? new Date(call.started_at) : new Date();
          await supabaseAdmin.from("outreach_lead_call_times").insert({
            organization_id: orgId,
            deal_id: link.deal_id,
            reached_at: reachedAt.toISOString(),
            weekday: reachedAt.getDay(),
            hour: reachedAt.getHours(),
            via_fonio: true,
          });
        }

        // === KI-Übergabe / qualified transfer ===
        // Fonio signals a qualified lead handover via event "call.qualified_transfer"
        // or a payload flag (qualified_transfer / handover.qualified === true).
        const isQualifiedTransfer =
          event.includes("qualified_transfer") ||
          event === "call.qualified_transfer" ||
          Boolean(payload.qualified_transfer) ||
          Boolean(call.qualified_transfer) ||
          Boolean(payload.handover?.qualified);

        if (isQualifiedTransfer && link.deal_id) {
          // Find the matching outreach contact (most recent active campaign for this deal)
          const { data: occ } = await supabaseAdmin.from("outreach_campaign_contacts")
            .select("id, assigned_to, outcome, campaign_id, outreach_campaigns!inner(created_by, organization_id)")
            .eq("deal_id", link.deal_id)
            .eq("outreach_campaigns.organization_id", orgId)
            .order("added_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          // Idempotency: if already handed over, skip side effects
          if (occ?.outcome === "qualifiziert_uebergabe") {
            return Response.json({ ok: true, id: logId, qualified_transfer: true, duplicate: true });
          }

          // Mark contact as done + handed over
          if (occ?.id) {
            await supabaseAdmin.from("outreach_campaign_contacts").update({
              status: "done",
              outcome: "qualifiziert_uebergabe",
              outcome_notes: "Fonio KI-Übergabe – qualifizierter Lead",
              fonio_call_log_id: logId,
              last_attempt_at: new Date().toISOString(),
            }).eq("id", occ.id);
          }

          // Pick assignee: campaign owner > campaign created_by > org admin
          let assignee: string | null = occ?.assigned_to ?? null;
          if (!assignee) assignee = (occ as any)?.outreach_campaigns?.created_by ?? null;
          if (!assignee) {
            const { data: admin } = await supabaseAdmin.from("organization_members")
              .select("user_id, roles:role_id(name)")
              .eq("organization_id", orgId)
              .eq("status", "active")
              .not("user_id", "is", null)
              .limit(20);
            const adminRow = (admin ?? []).find((m: any) =>
              ["Admin", "Super Admin", "Sales Manager", "Closer"].includes(m.roles?.name)
            ) ?? (admin ?? [])[0];
            assignee = adminRow?.user_id ?? null;
          }

          const summary = String(call.summary ?? payload.summary ?? "").slice(0, 500);
          const taskTitle = "⚡ KI-Übergabe – sofort übernehmen";
          const reason = summary || "Fonio hat einen qualifizierten Lead übergeben. Der Anrufer ist aktuell am Telefon oder erwartet einen schnellen Rückruf.";

          const { data: task } = await supabaseAdmin.from("tasks").insert({
            organization_id: orgId,
            case_id: link.deal_id,
            contact_id: link.contact_id,
            assigned_to: assignee,
            created_by: assignee,
            title: taskTitle,
            description: reason,
            type: "call",
            priority: "critical",
            status: "open",
            auto_generated: true,
            ai_reason: reason,
            due_at: new Date(Date.now() + 1000 * 60 * 15).toISOString(), // 15 min
          }).select("id").single();

          if (assignee) {
            await supabaseAdmin.from("notifications").insert({
              organization_id: orgId,
              user_id: assignee,
              type: "task_assigned",
              title: "⚡ KI-Übergabe wartet",
              body: reason.slice(0, 240),
              link: `/leads/${link.deal_id}`,
              entity_type: "task",
              entity_id: task?.id ?? null,
            });
          }
        }

        return Response.json({ ok: true, id: logId, qualified_transfer: isQualifiedTransfer });
      },
    },
  },
});
