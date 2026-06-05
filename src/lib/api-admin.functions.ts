import { createServerFn } from "@tanstack/react-start";
import { requireAal2 } from "@/lib/aal2-guard";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { getRequestHeader } from "@tanstack/react-start/server";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { auditLog } from "@/lib/audit.server";
import { assertSafeUrl } from "@/lib/ssrf-guard";


// API-Client-Admin braucht manage_api ODER manage_system_settings.
const requireApiAdmin = requirePermission("manage_api", "manage_system_settings");
// Webhook-Admin braucht manage_webhooks ODER manage_system_settings.
const requireWebhookAdmin = requirePermission("manage_webhooks", "manage_system_settings");

async function logKeyEvent(args: {
  orgId: string;
  userId: string | null;
  apiClientId: string | null;
  event: "created" | "viewed" | "copied" | "downloaded" | "revoked" | "list_viewed" | "revoke_failed";
  metadata?: Record<string, unknown>;
}) {
  try {
    const ua = (getRequestHeader("user-agent") ?? "").slice(0, 400);
    const ip = (getRequestHeader("x-forwarded-for") ?? getRequestHeader("cf-connecting-ip") ?? "").toString().split(",")[0]?.trim() || null;
    await supabaseAdmin.from("api_key_audit_log").insert({
      organization_id: args.orgId,
      user_id: args.userId,
      api_client_id: args.apiClientId,
      event: args.event,
      metadata: (args.metadata ?? {}) as any,
      user_agent: ua || null,
      ip_address: ip,
    });
  } catch (e) {
    console.error("[api_key_audit] insert failed", e);
  }
}

// ============= API CLIENTS =============
export const listApiClients = createServerFn({ method: "GET" })
  .middleware([requireApiAdmin, requireAal2])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data } = await supabaseAdmin.from("api_clients")
      .select("id, name, description, api_key_prefix, scopes, is_active, last_used_at, created_at, revoked_at")
      .eq("organization_id", orgId).order("created_at", { ascending: false });
    await logKeyEvent({ orgId, userId: context.userId, apiClientId: null, event: "list_viewed", metadata: { count: data?.length ?? 0 } });
    return data ?? [];
  });

export const createApiClient = createServerFn({ method: "POST" })
  .middleware([requireApiAdmin, requireAal2])
  .inputValidator((d: { name: string; description?: string; scopes: string[] }) =>
    z.object({
      name: z.string().min(1).max(120),
      description: z.string().max(500).optional(),
      scopes: z.array(z.string().min(1).max(64)).min(1).max(20),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    // Use hex encoding — base64url is not reliably supported in the Worker
    // node-compat Buffer and silently returns "" there.
    const raw = `vbk_live_${randomBytes(32).toString("hex")}`;
    const hash = createHash("sha256").update(raw).digest("hex");
    const prefix = raw.slice(0, 16);
    const { data: ins, error } = await supabaseAdmin.from("api_clients").insert({
      organization_id: orgId, name: data.name, description: data.description ?? null,
      api_key_hash: hash, api_key_prefix: prefix, scopes: data.scopes as any,
      created_by: context.userId,
    }).select("id, api_key_prefix").single();
    if (error || !ins) {
      console.error("[createApiClient] insert failed", error);
      throw new Response(error?.message ?? "Konnte Schlüssel nicht anlegen", { status: 500 });
    }
    if (!raw || raw.length < 20) {
      console.error("[createApiClient] generated key looked empty", { len: raw.length });
      throw new Response("Schlüsselerzeugung fehlgeschlagen", { status: 500 });
    }
    await logKeyEvent({
      orgId, userId: context.userId, apiClientId: ins.id, event: "created",
      metadata: { name: data.name, scopes: data.scopes, prefix: ins.api_key_prefix },
    });
    return { id: ins.id, prefix: ins.api_key_prefix, api_key: raw };
  });

export const revokeApiClient = createServerFn({ method: "POST" })
  .middleware([requireApiAdmin, requireAal2])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    const { data: existing, error: selErr } = await supabaseAdmin.from("api_clients")
      .select("id, name, api_key_prefix, is_active, revoked_at")
      .eq("id", data.id).eq("organization_id", orgId).maybeSingle();
    if (selErr || !existing) {
      await logKeyEvent({ orgId, userId: context.userId, apiClientId: data.id, event: "revoke_failed", metadata: { reason: "not_found" } });
      throw new Response("Schlüssel nicht gefunden", { status: 404 });
    }
    if (existing.is_active === false || existing.revoked_at) {
      await logKeyEvent({
        orgId, userId: context.userId, apiClientId: data.id, event: "revoke_failed",
        metadata: { reason: "already_revoked", prefix: existing.api_key_prefix },
      });
      return { ok: true, status: "already_revoked" as const, name: existing.name, prefix: existing.api_key_prefix };
    }
    const revokedAt = new Date().toISOString();
    const { data: upd, error: updErr } = await supabaseAdmin.from("api_clients").update({
      is_active: false, revoked_at: revokedAt,
    }).eq("id", data.id).eq("organization_id", orgId).select("id, name, api_key_prefix, is_active, revoked_at").single();
    if (updErr || !upd || upd.is_active !== false || !upd.revoked_at) {
      await logKeyEvent({
        orgId, userId: context.userId, apiClientId: data.id, event: "revoke_failed",
        metadata: { reason: updErr?.message ?? "update_no_effect" },
      });
      throw new Response(updErr?.message ?? "Widerruf fehlgeschlagen", { status: 500 });
    }
    await logKeyEvent({
      orgId, userId: context.userId, apiClientId: data.id, event: "revoked",
      metadata: { prefix: upd.api_key_prefix, name: upd.name },
    });
    return { ok: true, status: "revoked" as const, name: upd.name, prefix: upd.api_key_prefix, revoked_at: upd.revoked_at };
  });

export const recordApiKeyAccess = createServerFn({ method: "POST" })
  .middleware([requireApiAdmin, requireAal2])
  .inputValidator((d: { api_client_id?: string; event: "viewed" | "copied" | "downloaded"; prefix?: string }) =>
    z.object({
      api_client_id: z.string().uuid().optional(),
      event: z.enum(["viewed", "copied", "downloaded"]),
      prefix: z.string().max(64).optional(),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    await logKeyEvent({
      orgId, userId: context.userId, apiClientId: data.api_client_id ?? null,
      event: data.event, metadata: { prefix: data.prefix ?? null },
    });
    return { ok: true };
  });

export const listApiKeyAuditLog = createServerFn({ method: "GET" })
  .middleware([requireApiAdmin, requireAal2])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data } = await supabaseAdmin.from("api_key_audit_log")
      .select("id, event, metadata, user_id, api_client_id, created_at, api_clients:api_client_id(name, api_key_prefix), profiles:user_id(full_name, email)")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(100);
    return data ?? [];
  });

// ============= WEBHOOK ENDPOINTS =============
export const listWebhookEndpoints = createServerFn({ method: "GET" })
  .middleware([requireWebhookAdmin, requireAal2])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data } = await supabaseAdmin.from("webhook_endpoints")
      .select("id, name, target_url, subscribed_events, is_active, created_at")
      .eq("organization_id", orgId).order("created_at", { ascending: false });
    return data ?? [];
  });

export const createWebhookEndpoint = createServerFn({ method: "POST" })
  .middleware([requireWebhookAdmin, requireAal2])
  .inputValidator((d: { name: string; target_url: string; events: string[] }) =>
    z.object({
      name: z.string().min(1).max(120),
      target_url: z.string().url().max(500),
      events: z.array(z.string().min(1).max(64)).min(1).max(20),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    try {
      assertSafeUrl(new URL(data.target_url));
    } catch (e: any) {
      throw new Response(e?.message ?? "Ungültige Ziel-URL", { status: 400 });
    }
    const secret = `whsec_${randomBytes(32).toString("hex")}`;

    const { data: ins, error } = await supabaseAdmin.from("webhook_endpoints").insert({
      organization_id: orgId, name: data.name, target_url: data.target_url,
      subscribed_events: data.events as any, secret_hash: secret, is_active: true,
    }).select("id").single();
    if (error) throw new Response(error.message, { status: 500 });
    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: "webhook_endpoint.create",
      entityType: "webhook_endpoint",
      entityId: ins.id,
      newValues: { name: data.name, target_url: data.target_url, events: data.events },
    });
    return { id: ins.id, secret };
  });

export const toggleWebhookEndpoint = createServerFn({ method: "POST" })
  .middleware([requireWebhookAdmin, requireAal2])
  .inputValidator((d: { id: string; active: boolean }) =>
    z.object({ id: z.string().uuid(), active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    await supabaseAdmin.from("webhook_endpoints").update({ is_active: data.active })
      .eq("id", data.id).eq("organization_id", orgId);
    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: data.active ? "webhook_endpoint.enable" : "webhook_endpoint.disable",
      entityType: "webhook_endpoint",
      entityId: data.id,
      newValues: { is_active: data.active },
    });
    return { ok: true };
  });

export const deleteWebhookEndpoint = createServerFn({ method: "POST" })
  .middleware([requireWebhookAdmin, requireAal2])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    await supabaseAdmin.from("webhook_endpoints").delete()
      .eq("id", data.id).eq("organization_id", orgId);
    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: "webhook_endpoint.delete",
      entityType: "webhook_endpoint",
      entityId: data.id,
    });
    return { ok: true };
  });

// ============= TEST SEND =============
export const sendTestWebhook = createServerFn({ method: "POST" })
  .middleware([requireWebhookAdmin, requireAal2])
  .inputValidator((d: { endpoint_id: string }) => z.object({ endpoint_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = context.organizationId;
    const { error } = await supabaseAdmin.from("webhook_deliveries").insert({
      organization_id: orgId, webhook_endpoint_id: data.endpoint_id, event_type: "test.ping",
      payload: { ping: true, sent_by: context.userId, ts: new Date().toISOString() } as any,
      status: "pending" as any, next_retry_at: new Date().toISOString(),
    });
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });

// ============= DELIVERIES + REQUESTS =============
export const listRecentDeliveries = createServerFn({ method: "GET" })
  .middleware([requireWebhookAdmin, requireAal2])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data } = await supabaseAdmin.from("webhook_deliveries")
      .select("id, event_type, status, attempt_count, response_status, error_message, last_attempt_at, created_at, webhook_endpoints:webhook_endpoint_id(name)")
      .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(30);
    return data ?? [];
  });

export const listRecentApiRequests = createServerFn({ method: "GET" })
  .middleware([requireApiAdmin, requireAal2])
  .handler(async ({ context }) => {
    const orgId = context.organizationId;
    const { data } = await supabaseAdmin.from("api_requests")
      .select("id, endpoint, method, status_code, success, error_message, created_at, api_clients:api_client_id(name)")
      .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(30);
    return data ?? [];
  });
