import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { auditLog } from "@/lib/audit.server";

const requireTemplateAdmin = requirePermission("manage_system_settings");

export const listEmailTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data } = await supabase.from("email_templates").select("*").order("name");
    return { templates: data ?? [] };
  });

export const upsertEmailTemplate = createServerFn({ method: "POST" })
  .middleware([requireTemplateAdmin])
  .inputValidator((d: { id?: string; name: string; subject_template: string; body_template: string; is_active?: boolean }) =>
    z.object({
      id: z.string().uuid().optional(),
      name: z.string().min(1).max(255),
      subject_template: z.string().min(1).max(2000),
      body_template: z.string().min(1).max(50000),
      is_active: z.boolean().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId, organizationId } = context;
    const payload: any = { ...data, organization_id: organizationId, created_by: userId };
    if (data.id) {
      const { data: row, error } = await supabase
        .from("email_templates")
        .update(payload)
        .eq("id", data.id)
        .eq("organization_id", organizationId)
        .select()
        .single();
      if (error) throw error;
      await auditLog({
        organizationId,
        actorUserId: userId,
        action: "email_template.update",
        entityType: "email_template",
        entityId: data.id,
        newValues: { name: data.name, is_active: data.is_active },
      });
      return { template: row };
    }
    const { data: row, error } = await supabase.from("email_templates").insert(payload).select().single();
    if (error) throw error;
    await auditLog({
      organizationId,
      actorUserId: userId,
      action: "email_template.create",
      entityType: "email_template",
      entityId: row?.id ?? null,
      newValues: { name: data.name, is_active: data.is_active },
    });
    return { template: row };
  });

export const deleteEmailTemplate = createServerFn({ method: "POST" })
  .middleware([requireTemplateAdmin])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId, organizationId } = context;
    const { error } = await supabase
      .from("email_templates")
      .delete()
      .eq("id", data.id)
      .eq("organization_id", organizationId);
    if (error) throw error;
    await auditLog({
      organizationId,
      actorUserId: userId,
      action: "email_template.delete",
      entityType: "email_template",
      entityId: data.id,
    });
    return { ok: true };
  });
