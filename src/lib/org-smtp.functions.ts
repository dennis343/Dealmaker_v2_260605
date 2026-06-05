import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withSupabaseAuthHeaders } from "@/lib/supabase-auth-function-middleware";
import { encryptSecret } from "@/lib/mail-crypto.server";
import { auditLog } from "@/lib/audit.server";

const requireOrgAdmin = requirePermission("manage_system_settings");

export const getOrgSmtpFallback = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireOrgAdmin])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data } = await supabaseAdmin
      .from("organizations")
      .select("smtp_host, smtp_port, smtp_username, smtp_from_email, smtp_use_tls, smtp_password_encrypted")
      .eq("id", orgId)
      .maybeSingle();
    return {
      host: data?.smtp_host ?? "",
      port: data?.smtp_port ?? null,
      username: data?.smtp_username ?? "",
      from_email: data?.smtp_from_email ?? "",
      use_tls: data?.smtp_use_tls ?? true,
      has_password: !!data?.smtp_password_encrypted,
    };
  });

const SaveSchema = z.object({
  host: z.string().max(255).optional().nullable(),
  port: z.number().int().min(1).max(65535).optional().nullable(),
  username: z.string().max(255).optional().nullable(),
  password: z.string().min(1).max(500).optional().nullable(),
  from_email: z.string().email().max(255).optional().nullable(),
  use_tls: z.boolean().optional(),
});

export const saveOrgSmtpFallback = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireOrgAdmin])
  .inputValidator((d: unknown) => SaveSchema.parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    const patch: Record<string, unknown> = {
      smtp_host: data.host || null,
      smtp_port: data.port ?? null,
      smtp_username: data.username || null,
      smtp_from_email: data.from_email || null,
      smtp_use_tls: data.use_tls ?? true,
    };
    if (data.password) {
      patch.smtp_password_encrypted = await encryptSecret(data.password);
    }
    const { error } = await supabaseAdmin
      .from("organizations")
      .update(patch as never)
      .eq("id", orgId);
    if (error) throw new Error(error.message);
    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: "org_smtp.update",
      entityType: "org_smtp_settings",
      entityId: orgId,
      newValues: { ...patch, password_changed: !!data.password },
    });
    return { ok: true };
  });

export const clearOrgSmtpFallback = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireOrgAdmin])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    await supabaseAdmin
      .from("organizations")
      .update({
        smtp_host: null,
        smtp_port: null,
        smtp_username: null,
        smtp_password_encrypted: null,
        smtp_from_email: null,
      })
      .eq("id", orgId);
    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: "org_smtp.clear",
      entityType: "org_smtp_settings",
      entityId: orgId,
    });
    return { ok: true };
  });
