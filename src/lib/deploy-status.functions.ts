import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { APP_VERSION } from "@/lib/version";

const LOVABLE_PROJECT_ID = "645eaa3d-2130-4c19-a15f-f150f6731a0d";

export const getDeployStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    // Latest released version in DB
    const { data: latest } = await supabaseAdmin
      .from("app_versions")
      .select("version, released_at, summary")
      .order("released_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Last webhook delivery
    const { data: lastDelivery } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("id, status, created_at, attempt_count")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Pending webhook deliveries (queue size)
    const { count: pendingDeliveries } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending", "retrying"]);

    // Recent inbound API requests
    const { data: lastApi } = await supabaseAdmin
      .from("api_requests")
      .select("id, created_at, status_code, endpoint, method")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Module status overview
    const { data: modules } = await supabaseAdmin
      .from("module_status")
      .select("module_key, module_name, status, enabled, last_error_at, last_error_message, last_event_at");

    const errorModules = (modules ?? []).filter((m) => m.status === "critical" || m.status === "warning");

    return {
      frontend_version: APP_VERSION,
      backend_version: latest?.version ?? null,
      backend_released_at: latest?.released_at ?? null,
      backend_summary: latest?.summary ?? null,
      version_match: latest?.version === APP_VERSION,
      last_webhook_delivery: lastDelivery,
      pending_deliveries: pendingDeliveries ?? 0,
      last_api_request: lastApi,
      modules: modules ?? [],
      modules_with_errors: errorModules.length,
      lovable_project_id: LOVABLE_PROJECT_ID,
      checked_at: new Date().toISOString(),
    };
  });
