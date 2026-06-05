// Per-user notification preferences (auto-open inbound + push enabled).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getNotificationPrefs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase
      .from("user_notification_prefs")
      .select("auto_open_inbound, push_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    return {
      autoOpenInbound: data?.auto_open_inbound ?? true,
      pushEnabled: data?.push_enabled ?? true,
    };
  });

export const updateNotificationPrefs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({
    autoOpenInbound: z.boolean().optional(),
    pushEnabled: z.boolean().optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const patch: { user_id: string; auto_open_inbound?: boolean; push_enabled?: boolean } = { user_id: userId };
    if (typeof data.autoOpenInbound === "boolean") patch.auto_open_inbound = data.autoOpenInbound;
    if (typeof data.pushEnabled === "boolean") patch.push_enabled = data.pushEnabled;
    const { error } = await supabase
      .from("user_notification_prefs")
      .upsert(patch, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
