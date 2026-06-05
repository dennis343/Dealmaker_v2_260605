// Server-side helper to enqueue a notification email from server functions.
// Uses the admin client to enqueue directly via the `enqueue_email` RPC, so
// internal triggers (e.g. coach assigns a training plan) don't need a user
// bearer token. Mirrors the behavior of /lovable/email/transactional/send.
import * as React from "react";
import { render } from "@react-email/components";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { TEMPLATES } from "@/lib/email-templates/registry";

const SENDER_DOMAIN = "notify.beleg.eskalator.ag";
const FROM_DOMAIN = "notify.beleg.eskalator.ag";
const SITE_NAME = "verbracken-lead-compass";

function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SendNotificationParams {
  templateName?: string;
  to: string;
  templateData: Record<string, any>;
  idempotencyKey: string;
}

export async function sendNotificationEmail(
  params: SendNotificationParams,
): Promise<{ ok: boolean; reason?: string }> {
  try {
    const templateName = params.templateName ?? "notification";
    const template = TEMPLATES[templateName];
    if (!template) return { ok: false, reason: "template_not_found" };

    const recipient = (template.to || params.to || "").toLowerCase();
    if (!recipient) return { ok: false, reason: "no_recipient" };

    const admin = supabaseAdmin;

    // Suppression check
    const { data: suppressed } = await admin
      .from("suppressed_emails")
      .select("id")
      .eq("email", recipient)
      .maybeSingle();
    if (suppressed) return { ok: false, reason: "suppressed" };

    // Unsubscribe token (one per email)
    let unsubscribeToken: string | null = null;
    const { data: existing } = await admin
      .from("email_unsubscribe_tokens")
      .select("token, used_at")
      .eq("email", recipient)
      .maybeSingle();
    if (existing && !existing.used_at) {
      unsubscribeToken = existing.token;
    } else if (!existing) {
      const newToken = generateToken();
      await admin
        .from("email_unsubscribe_tokens")
        .upsert({ token: newToken, email: recipient }, { onConflict: "email", ignoreDuplicates: true });
      const { data: stored } = await admin
        .from("email_unsubscribe_tokens")
        .select("token")
        .eq("email", recipient)
        .maybeSingle();
      unsubscribeToken = stored?.token ?? newToken;
    } else {
      return { ok: false, reason: "suppressed" };
    }

    // Render
    const element = React.createElement(template.component, params.templateData);
    const html = await render(element);
    const text = await render(element, { plainText: true });
    const subject =
      typeof template.subject === "function"
        ? template.subject(params.templateData)
        : template.subject;

    const messageId = crypto.randomUUID();

    await admin.from("email_send_log").insert({
      message_id: messageId,
      template_name: templateName,
      recipient_email: recipient,
      status: "pending",
    });

    const { error } = await admin.rpc("enqueue_email", {
      queue_name: "transactional_emails",
      payload: {
        message_id: messageId,
        to: recipient,
        from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
        sender_domain: SENDER_DOMAIN,
        subject,
        html,
        text,
        purpose: "transactional",
        label: templateName,
        idempotency_key: params.idempotencyKey,
        unsubscribe_token: unsubscribeToken,
        queued_at: new Date().toISOString(),
      },
    });
    if (error) {
      await admin.from("email_send_log").insert({
        message_id: messageId,
        template_name: templateName,
        recipient_email: recipient,
        status: "failed",
        error_message: `enqueue_email: ${error.message}`,
      });
      return { ok: false, reason: "enqueue_failed" };
    }
    return { ok: true };
  } catch (err) {
    console.error("[sendNotificationEmail] unexpected error", err);
    return { ok: false, reason: "exception" };
  }
}
