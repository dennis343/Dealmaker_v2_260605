import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withSupabaseAuthHeaders } from "@/lib/supabase-auth-function-middleware";

export const getFeatureTourStatus = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { tourKey: string }) =>
    z.object({ tourKey: z.string().min(1).max(64) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row } = await supabase
      .from("user_feature_tours")
      .select("status, started_at, completed_at, step_index")
      .eq("user_id", userId)
      .eq("tour_key", data.tourKey)
      .maybeSingle();
    return {
      status: (row?.status as string | undefined) ?? "pending",
      step_index: (row as any)?.step_index ?? 0,
      row,
    };
  });

export const setFeatureTourStatus = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator(
    (d: { tourKey: string; status: "started" | "completed" | "skipped"; stepIndex?: number }) =>
      z
        .object({
          tourKey: z.string().min(1).max(64),
          status: z.enum(["started", "completed", "skipped"]),
          stepIndex: z.number().int().min(0).max(999).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { status: data.status };
    if (typeof data.stepIndex === "number") patch.step_index = data.stepIndex;
    if (data.status === "started") patch.started_at = now;
    if (data.status === "completed" || data.status === "skipped") patch.completed_at = now;

    const { error } = await supabase
      .from("user_feature_tours")
      .upsert(
        { user_id: userId, tour_key: data.tourKey, ...patch },
        { onConflict: "user_id,tour_key" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const resetFeatureTour = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { tourKey: string }) =>
    z.object({ tourKey: z.string().min(1).max(64) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("user_feature_tours")
      .upsert(
        {
          user_id: userId,
          tour_key: data.tourKey,
          status: "pending",
          started_at: null,
          completed_at: null,
          step_index: 0,
        },
        { onConflict: "user_id,tour_key" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Reine Schritt-Persistenz (für Resume bei nächstem Login)
export const setFeatureTourStep = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { tourKey: string; stepIndex: number }) =>
    z
      .object({
        tourKey: z.string().min(1).max(64),
        stepIndex: z.number().int().min(0).max(999),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("user_feature_tours")
      .upsert(
        {
          user_id: userId,
          tour_key: data.tourKey,
          status: "started",
          step_index: data.stepIndex,
        },
        { onConflict: "user_id,tour_key" },
      );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Admin-Reset: Demo-Umgebung der eigenen Org auf definierten Ausgangszustand
export const resetDemoEnvironment = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { organizationId: string }) =>
    z.object({ organizationId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: result, error } = await supabase.rpc("reset_demo_environment", {
      p_org_id: data.organizationId,
    });
    if (error) throw new Error(error.message);
    return result as {
      ok: boolean;
      demo_users: number;
      tours_reset: number;
      notes_deleted: number;
      tasks_deleted: number;
      feedback_deleted: number;
    };
  });
