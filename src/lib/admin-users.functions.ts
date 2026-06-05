import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { randomBytes } from "crypto";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { requireAal2 } from "@/lib/aal2-guard";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { render } from "@react-email/components";
import * as React from "react";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { auditLog } from "@/lib/audit.server";

const SITE_NAME = "Anwalt";
const SENDER_DOMAIN = "notify.beleg.eskalator.ag";
const FROM_DOMAIN = "notify.beleg.eskalator.ag";

const requireManageUsers = requirePermission("manage_users");

function generateTempPassword(): string {
  // 16 char base64 with mixed case + digits
  const buf = randomBytes(12).toString("base64").replace(/[+/=]/g, "");
  return `${buf}!9`;
}

async function logAudit(
  orgId: string,
  actorId: string,
  action: string,
  targetEmail: string,
  memberId?: string | null,
  extra?: Record<string, unknown>,
) {
  await auditLog({
    organizationId: orgId,
    actorUserId: actorId,
    action,
    entityType: "user",
    entityId: memberId ?? null,
    newValues: { target_email: targetEmail, ...(extra ?? {}) },
  });
}

async function getMember(orgId: string, memberId: string) {
  const { data, error } = await supabaseAdmin
    .from("organization_members")
    .select("id, organization_id, email, user_id, status")
    .eq("id", memberId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (error || !data) throw new Response("Mitglied nicht gefunden", { status: 404 });
  return data;
}

async function ensureAuthUserForMember(member: { id: string; email: string; user_id: string | null }) {
  if (member.user_id) return member.user_id;
  // Try to find existing auth user by email
  const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const existing = list?.users.find((u) => (u.email || "").toLowerCase() === member.email.toLowerCase());
  if (existing) {
    await supabaseAdmin.from("organization_members").update({
      user_id: existing.id,
      status: "active",
      joined_at: new Date().toISOString(),
    }).eq("id", member.id);
    return existing.id;
  }
  // Create new auth user (confirmed)
  const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
    email: member.email,
    email_confirm: true,
  });
  if (error || !created.user) throw new Response(error?.message || "Konnte Auth-Nutzer nicht anlegen", { status: 500 });
  await supabaseAdmin.from("organization_members").update({
    user_id: created.user.id,
    status: "active",
    joined_at: new Date().toISOString(),
  }).eq("id", member.id);
  return created.user.id;
}

async function enqueueAuthEmail(args: {
  to: string; subject: string; html: string; text: string; label: string;
}) {
  const messageId = crypto.randomUUID();
  await supabaseAdmin.from("email_send_log").insert({
    message_id: messageId,
    template_name: args.label,
    recipient_email: args.to,
    status: "pending",
  } as any);

  const { error } = await supabaseAdmin.rpc("enqueue_email", {
    queue_name: "auth_emails",
    payload: {
      message_id: messageId,
      to: args.to,
      from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
      sender_domain: SENDER_DOMAIN,
      subject: args.subject,
      html: args.html,
      text: args.text,
      purpose: "transactional",
      label: args.label,
      idempotency_key: crypto.randomUUID(),
      queued_at: new Date().toISOString(),
    } as any,
  });
  if (error) throw new Response(`Konnte E-Mail nicht einreihen: ${error.message}`, { status: 500 });
}

async function sendCredentialsEmail(member: { email: string }, tempPassword: string, loginUrl: string) {
  const tpl = TEMPLATES["admin-credentials"];
  if (!tpl) throw new Response("Template fehlt", { status: 500 });
  const element = React.createElement(tpl.component, {
    email: member.email,
    tempPassword,
    loginUrl,
    siteName: SITE_NAME,
  });
  const html = await render(element);
  const text = await render(element, { plainText: true });

  await enqueueAuthEmail({
    to: member.email,
    subject: `Deine Zugangsdaten für ${SITE_NAME}`,
    html, text,
    label: "admin_credentials",
  });
}

// ============= ADMIN: Set password directly =============
export const adminSetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireManageUsers, requireAal2])
  .inputValidator((d: { member_id: string; new_password: string }) =>
    z.object({
      member_id: z.string().uuid(),
      new_password: z.string().min(8).max(128),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    const member = await getMember(orgId, data.member_id);
    const authUserId = await ensureAuthUserForMember(member);

    const { error } = await supabaseAdmin.auth.admin.updateUserById(authUserId, {
      password: data.new_password,
    });
    if (error) throw new Response(error.message, { status: 500 });

    await logAudit(orgId, context.userId, "admin.password_set", member.email, member.id);
    return { ok: true };
  });

// ============= ADMIN: Invite member and send credentials immediately =============
export const adminInviteAndSendCredentials = createServerFn({ method: "POST" })
  .middleware([requireManageUsers, requireAal2])
  .inputValidator((d: { email: string; role_id: string; login_url?: string }) =>
    z.object({
      email: z.string().email(),
      role_id: z.string().uuid(),
      login_url: z.string().url().optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    const email = data.email.toLowerCase().trim();
    const { data: existingMember, error: existingError } = await supabaseAdmin
      .from("organization_members")
      .select("id, organization_id, email, user_id, status")
      .eq("organization_id", orgId)
      .eq("email", email)
      .maybeSingle();

    if (existingError) throw new Response(existingError.message, { status: 500 });

    const { data: member, error } = await supabaseAdmin
      .from("organization_members")
      .upsert({
        organization_id: orgId,
        email,
        role_id: data.role_id,
        status: existingMember?.status ?? "invited",
        user_id: existingMember?.user_id ?? null,
      }, { onConflict: "organization_id,email" })
      .select("id, organization_id, email, user_id, status")
      .single();

    if (error || !member) throw new Response(error?.message || "Einladung fehlgeschlagen", { status: 500 });

    const authUserId = await ensureAuthUserForMember(member);
    const tempPassword = generateTempPassword();
    const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(authUserId, {
      password: tempPassword,
    });
    if (updErr) throw new Response(updErr.message, { status: 500 });

    const loginUrl = data.login_url || `https://${SENDER_DOMAIN.replace(/^notify\./, "")}/login`;
    await sendCredentialsEmail(member, tempPassword, loginUrl);
    await logAudit(orgId, context.userId, "admin.invite_credentials_sent", email, member.id, { role_id: data.role_id });
    return { ok: true };
  });

// ============= ADMIN: Send password reset link =============
export const adminSendPasswordReset = createServerFn({ method: "POST" })
  .middleware([requireManageUsers, requireAal2])
  .inputValidator((d: { member_id: string; redirect_to?: string }) =>
    z.object({
      member_id: z.string().uuid(),
      redirect_to: z.string().url().optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    const member = await getMember(orgId, data.member_id);
    await ensureAuthUserForMember(member);

    const redirectTo = data.redirect_to || `https://${SENDER_DOMAIN.replace(/^notify\./, "")}/reset-password`;
    const { data: linkData, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: member.email,
      options: { redirectTo },
    });
    if (error || !linkData?.properties?.action_link) {
      throw new Response(error?.message || "Konnte Link nicht erzeugen", { status: 500 });
    }

    const { RecoveryEmail } = await import("@/lib/email-templates/recovery");
    const element = React.createElement(RecoveryEmail, {
      siteName: SITE_NAME,
      confirmationUrl: linkData.properties.action_link,
    });
    const html = await render(element);
    const text = await render(element, { plainText: true });

    await enqueueAuthEmail({
      to: member.email,
      subject: "Passwort zurücksetzen",
      html, text,
      label: "admin_password_reset",
    });
    await logAudit(orgId, context.userId, "admin.password_reset_sent", member.email, member.id);
    return { ok: true };
  });

// ============= ADMIN: Send credentials (temp password) =============
export const adminSendCredentials = createServerFn({ method: "POST" })
  .middleware([requireManageUsers, requireAal2])
  .inputValidator((d: { member_id: string; custom_password?: string; login_url?: string }) =>
    z.object({
      member_id: z.string().uuid(),
      custom_password: z.string().min(8).max(128).optional(),
      login_url: z.string().url().optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    const member = await getMember(orgId, data.member_id);
    const authUserId = await ensureAuthUserForMember(member);

    const tempPassword = data.custom_password || generateTempPassword();
    const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(authUserId, {
      password: tempPassword,
    });
    if (updErr) throw new Response(updErr.message, { status: 500 });

    const loginUrl = data.login_url || `https://${SENDER_DOMAIN.replace(/^notify\./, "")}/login`;
    await sendCredentialsEmail(member, tempPassword, loginUrl);
    await logAudit(orgId, context.userId, "admin.credentials_sent", member.email, member.id, { custom_password: !!data.custom_password });
    return { ok: true };
  });

// ============= ADMIN: List sign-in timestamps for org members =============
export const adminListMemberLogins = createServerFn({ method: "GET" })
  .middleware([requireManageUsers, requireAal2])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data: members } = await supabaseAdmin
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", orgId);
    const ids = (members ?? []).map((m: any) => m.user_id).filter(Boolean) as string[];
    const out: Record<string, { created_at: string | null; last_sign_in_at: string | null }> = {};
    // page through users (<=200 typical)
    let page = 1;
    const perPage = 200;
    for (;;) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
      if (error) throw new Response(error.message, { status: 500 });
      for (const u of data?.users ?? []) {
        if (ids.includes(u.id)) {
          out[u.id] = {
            created_at: (u as any).created_at ?? null,
            last_sign_in_at: (u as any).last_sign_in_at ?? null,
          };
        }
      }
      if (!data?.users?.length || data.users.length < perPage) break;
      page += 1;
      if (page > 25) break; // safety
    }
    return out;
  });
