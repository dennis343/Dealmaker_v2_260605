// Server fn: Admin-Auflistung der Company-Context-Crawl-Logs.
import { createServerFn } from "@tanstack/react-start";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";

const requireOrgAdmin = requirePermission("manage_system_settings");

const Schema = z.object({
  limit: z.number().int().min(1).max(500).optional(),
  only_errors: z.boolean().optional(),
});

export const listCompanyContextCrawlLogs = createServerFn({ method: "POST" })
  .middleware([requireOrgAdmin])
  .inputValidator((d: unknown) => Schema.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = (context as any).organizationId as string;
    const limit = data.limit ?? 100;

    let q = supabaseAdmin
      .from("company_context_crawl_logs" as any)
      .select("id, user_id, requested_url, final_url, ok, status_code, error, context_chars, duration_ms, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (data.only_errors) q = q.eq("ok", false);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    // Profile-Namen für die User-IDs nachladen.
    const userIds = Array.from(new Set((rows ?? []).map((r: any) => r.user_id).filter(Boolean)));
    let profiles: Record<string, { full_name: string | null; email: string | null }> = {};
    if (userIds.length) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, full_name, email")
        .in("id", userIds);
      profiles = Object.fromEntries((profs ?? []).map((p: any) => [p.id, { full_name: p.full_name, email: p.email }]));
    }

    return {
      rows: (rows ?? []).map((r: any) => ({
        ...r,
        actor_name: r.user_id ? profiles[r.user_id]?.full_name ?? null : null,
        actor_email: r.user_id ? profiles[r.user_id]?.email ?? null : null,
      })),
    };
  });
