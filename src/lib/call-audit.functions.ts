// Server functions for call-block audit logging.
// Persists every call attempt that was blocked client-side because the
// telephony API or central number is not (yet) usable.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withSupabaseAuthHeaders } from "@/lib/supabase-auth-function-middleware";

const Schema = z.object({
  reason: z.string().min(1).max(80),
  central_enabled: z.boolean().optional().nullable(),
  central_api_active: z.boolean().optional().nullable(),
  central_label: z.string().max(120).optional().nullable(),
  central_number: z.string().max(40).optional().nullable(),
  page_path: z.string().max(400).optional().nullable(),
  user_agent: z.string().max(500).optional().nullable(),
});

export const logCallBlockEvent = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof Schema>) => Schema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: m } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    if (!m?.organization_id) return { ok: false };

    const { error } = await supabase.from("call_block_events").insert({
      organization_id: m.organization_id,
      user_id: userId,
      reason: data.reason,
      central_enabled: data.central_enabled ?? null,
      central_api_active: data.central_api_active ?? null,
      central_label: data.central_label ?? null,
      central_number: data.central_number ?? null,
      page_path: data.page_path ?? null,
      user_agent: data.user_agent ?? null,
    });
    return { ok: !error };
  });

export const listCallBlockEvents = createServerFn({ method: "GET" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context as any;
    const { data, error } = await supabase
      .from("call_block_events")
      .select("id, user_id, reason, central_enabled, central_api_active, central_label, central_number, page_path, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return { rows: [] as any[] };
    return { rows: data ?? [] };
  });
