import { createServerFn } from "@tanstack/react-start";
import { requireAal2 } from "@/lib/aal2-guard";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getTrustedOrigin } from "@/lib/safe-origin.server";
import { encryptSecret, decryptSecret } from "@/lib/mail-crypto.server";
import { auditLog } from "@/lib/audit.server";
import { z } from "zod";
import crypto from "crypto";

const CALENDLY_API = "https://api.calendly.com";
const ORG_SLUG = "anwalt";
const CALENDLY_REQUIRED_SCOPES = ["users:read", "scheduled_events:read", "webhooks:write"];

class CalendlyApiError extends Error {
  status: number;
  requiredScopes: string[];
  constructor(status: number, message: string, requiredScopes: string[] = []) {
    super(message);
    this.name = "CalendlyApiError";
    this.status = status;
    this.requiredScopes = requiredScopes;
  }
}

function collectRequiredScopes(value: unknown, scopes = new Set<string>()) {
  if (!value || typeof value !== "object") return scopes;
  if (Array.isArray(value)) { value.forEach((item) => collectRequiredScopes(item, scopes)); return scopes; }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if ((key === "required_scopes" || key === "requiredScopes") && Array.isArray(nested)) {
      nested.filter((s): s is string => typeof s === "string").forEach((s) => scopes.add(s));
    } else collectRequiredScopes(nested, scopes);
  }
  return scopes;
}

function calendlyErrorMessage(status: number, fallback: string, body: unknown) {
  const requiredScopes = Array.from(collectRequiredScopes(body));
  const mentionsScopes = /required_scopes|scope|permission/i.test(fallback);
  if (status === 403 && (mentionsScopes || requiredScopes.length > 0)) {
    const concrete = requiredScopes.length ? requiredScopes : CALENDLY_REQUIRED_SCOPES;
    return { message: `Calendly API 403: Token fehlen Berechtigungen. Benötigte Scopes: ${CALENDLY_REQUIRED_SCOPES.join(", ")}. Calendly meldet: ${concrete.join(", ")}.`, requiredScopes: concrete };
  }
  return { message: `Calendly API ${status}: ${fallback}`, requiredScopes };
}

async function getOrgId(): Promise<string> {
  const { data, error } = await supabaseAdmin.from("organizations").select("id").eq("slug", ORG_SLUG).single();
  if (error || !data) throw new Error("Organisation nicht gefunden");
  return data.id;
}

async function calendlyFetch(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${CALENDLY_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const msg = body?.message || body?.title || text || res.statusText;
    const f = calendlyErrorMessage(res.status, msg, body);
    throw new CalendlyApiError(res.status, f.message, f.requiredScopes);
  }
  return body;
}

async function refreshOAuth(clientId: string, clientSecret: string, refreshToken: string) {
  const res = await fetch(`${CALENDLY_API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token", client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken,
    }),
  });
  if (!res.ok) throw new Error(`OAuth refresh fehlgeschlagen: ${res.status}`);
  return res.json() as Promise<{ access_token: string; refresh_token?: string; expires_in: number }>;
}

// ---------- User-scoped helpers ----------

async function getActiveUserToken(userId: string): Promise<string | null> {
  const { data: row } = await supabaseAdmin.from("user_calendly_integrations")
    .select("*").eq("user_id", userId).maybeSingle();
  if (!row) return null;
  const r = row as any;
  if (r.auth_method === "pat") return await decryptSecret(r.personal_access_token_encrypted);
  const accessToken = await decryptSecret(r.oauth_access_token_encrypted);
  if (!accessToken) return null;
  const exp = r.oauth_token_expires_at ? new Date(r.oauth_token_expires_at).getTime() : 0;
  const refreshToken = await decryptSecret(r.oauth_refresh_token_encrypted);
  const clientSecret = await decryptSecret(r.oauth_client_secret_encrypted);
  if (exp - Date.now() < 60_000 && refreshToken && r.oauth_client_id && clientSecret) {
    const refreshed = await refreshOAuth(r.oauth_client_id, clientSecret, refreshToken);
    await supabaseAdmin.from("user_calendly_integrations").update({
      oauth_access_token_encrypted: await encryptSecret(refreshed.access_token),
      oauth_refresh_token_encrypted: refreshed.refresh_token ? await encryptSecret(refreshed.refresh_token) : r.oauth_refresh_token_encrypted,
      oauth_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
    } as never).eq("user_id", userId);
    return refreshed.access_token;
  }
  return accessToken;
}

// ---------- Org fallback (legacy) ----------

async function getActiveOrgToken(orgId: string): Promise<string | null> {
  const { data: row } = await supabaseAdmin.from("calendly_integrations").select("*").eq("organization_id", orgId).maybeSingle();
  if (!row) return null;
  const r = row as any;
  if (r.auth_method === "pat") return await decryptSecret(r.personal_access_token_encrypted);
  const accessToken = await decryptSecret(r.oauth_access_token_encrypted);
  if (!accessToken) return null;
  const exp = r.oauth_token_expires_at ? new Date(r.oauth_token_expires_at).getTime() : 0;
  const refreshToken = await decryptSecret(r.oauth_refresh_token_encrypted);
  const clientSecret = await decryptSecret(r.oauth_client_secret_encrypted);
  if (exp - Date.now() < 60_000 && refreshToken && r.oauth_client_id && clientSecret) {
    const refreshed = await refreshOAuth(r.oauth_client_id, clientSecret, refreshToken);
    await supabaseAdmin.from("calendly_integrations").update({
      oauth_access_token_encrypted: await encryptSecret(refreshed.access_token),
      oauth_refresh_token_encrypted: refreshed.refresh_token ? await encryptSecret(refreshed.refresh_token) : r.oauth_refresh_token_encrypted,
      oauth_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
    } as never).eq("organization_id", orgId);
    return refreshed.access_token;
  }
  return accessToken;
}

// ============================================================
// Per-user server functions (NEW primary API)
// ============================================================

export const getMyCalendlyIntegration = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const origin = getTrustedOrigin();
    const { data } = await supabaseAdmin.from("user_calendly_integrations")
      .select("*").eq("user_id", context.userId).maybeSingle();
    const base = {
      oauth_redirect_uri: `${origin}/api/calendly/oauth/callback`,
      webhook_url: `${origin}/api/public/calendly-webhook`,
    };
    if (!data) return base;
    const d = data as any;
    return {
      ...base,
      id: d.id,
      auth_method: d.auth_method,
      has_pat: !!d.personal_access_token_encrypted,
      oauth_client_id: d.oauth_client_id,
      has_oauth_secret: !!d.oauth_client_secret_encrypted,
      has_oauth_token: !!d.oauth_access_token_encrypted,
      oauth_token_expires_at: d.oauth_token_expires_at,
      calendly_user_uri: d.calendly_user_uri,
      calendly_organization_uri: d.calendly_organization_uri,
      calendly_user_email: d.calendly_user_email,
      calendly_scheduling_url: d.calendly_scheduling_url,
      webhook_subscription_uri: d.webhook_subscription_uri,
      webhook_scope: d.webhook_scope,
      webhook_events: d.webhook_events,
      is_connected: d.is_connected,
      last_connected_at: d.last_connected_at,
      last_error: d.last_error,
    };
  });

export const saveMyCalendlyPAT = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .inputValidator((d) => z.object({ token: z.string().min(20) }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await getOrgId();
    const me = await calendlyFetch(data.token, "/users/me");
    const user = me?.resource;
    if (!user?.uri) throw new Error("Calendly /users/me lieferte keinen Nutzer zurück");
    const { error } = await supabaseAdmin.from("user_calendly_integrations").upsert({
      user_id: context.userId,
      organization_id: orgId,
      auth_method: "pat",
      personal_access_token_encrypted: await encryptSecret(data.token),
      calendly_user_uri: user.uri,
      calendly_organization_uri: user.current_organization ?? null,
      calendly_user_email: user.email ?? null,
      calendly_scheduling_url: user.scheduling_url ?? null,
      is_connected: true,
      last_connected_at: new Date().toISOString(),
      last_error: null,
    } as never, { onConflict: "user_id" });
    if (error) throw new Error(`DB-Speichern fehlgeschlagen: ${error.message}`);
    await auditLog({ organizationId: orgId, actorUserId: context.userId, action: "calendly_user.connect_pat", entityType: "user_calendly_integrations", entityId: context.userId, newValues: { auth_method: "pat", email: user.email } });
    return { ok: true, email: user.email, scheduling_url: user.scheduling_url };
  });

export const testMyCalendly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const token = await getActiveUserToken(context.userId);
    if (!token) throw new Error("Du hast Calendly noch nicht verbunden");
    try {
      const me = await calendlyFetch(token, "/users/me");
      const user = me?.resource;
      if (!user?.uri) throw new Error("Keine Antwort von Calendly");
      await supabaseAdmin.from("user_calendly_integrations").update({
        is_connected: true, last_connected_at: new Date().toISOString(), last_error: null,
        calendly_user_email: user.email ?? null, calendly_user_uri: user.uri,
        calendly_organization_uri: user.current_organization ?? null,
        calendly_scheduling_url: user.scheduling_url ?? null,
      }).eq("user_id", context.userId);
      return { ok: true, email: user.email, scheduling_url: user.scheduling_url };
    } catch (e: any) {
      await supabaseAdmin.from("user_calendly_integrations").update({
        is_connected: false, last_error: e.message ?? String(e),
      }).eq("user_id", context.userId);
      throw e;
    }
  });

export const saveMyCalendlyOAuthClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .inputValidator((d) => z.object({ client_id: z.string().min(5), client_secret: z.string().min(5) }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await getOrgId();
    await supabaseAdmin.from("user_calendly_integrations").upsert({
      user_id: context.userId, organization_id: orgId,
      auth_method: "oauth", oauth_client_id: data.client_id,
      oauth_client_secret_encrypted: await encryptSecret(data.client_secret),
    } as never, { onConflict: "user_id" });
    await auditLog({ organizationId: orgId, actorUserId: context.userId, action: "calendly_user.set_oauth_client", entityType: "user_calendly_integrations", entityId: context.userId, newValues: { client_id: data.client_id } });
    return { ok: true };
  });

export const buildMyCalendlyAuthorizeUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async ({ context }) => {
    const orgId = await getOrgId();
    const { data: row } = await supabaseAdmin.from("user_calendly_integrations")
      .select("oauth_client_id").eq("user_id", context.userId).maybeSingle();
    if (!row?.oauth_client_id) throw new Error("OAuth Client ID fehlt");
    const state = crypto.randomBytes(16).toString("hex");
    await supabaseAdmin.from("oauth_states").insert({
      state, user_id: context.userId, organization_id: orgId, provider: "calendly",
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    const origin = getTrustedOrigin();
    const redirectUri = `${origin}/api/calendly/oauth/callback`;
    const url = new URL("https://auth.calendly.com/oauth/authorize");
    url.searchParams.set("client_id", row.oauth_client_id);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", CALENDLY_REQUIRED_SCOPES.join(" "));
    url.searchParams.set("state", state);
    return { url: url.toString(), redirect_uri: redirectUri };
  });

export const createMyCalendlyWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async ({ context }) => {
    const token = await getActiveUserToken(context.userId);
    if (!token) throw new Error("Bitte zuerst Calendly verbinden");
    const { data: row } = await supabaseAdmin.from("user_calendly_integrations")
      .select("calendly_user_uri, calendly_organization_uri").eq("user_id", context.userId).maybeSingle();
    if (!row?.calendly_organization_uri) throw new Error("Calendly-Organisation unbekannt — bitte erneut verbinden");
    const origin = getTrustedOrigin();
    const callbackUrl = `${origin}/api/public/calendly-webhook`.replace(/\s+/g, "");
    try { new URL(callbackUrl); } catch { throw new Error(`Webhook-URL ungültig: "${callbackUrl}"`); }
    const signingKey = crypto.randomBytes(32).toString("hex");
    const body: Record<string, unknown> = {
      url: callbackUrl,
      events: ["invitee.created", "invitee.canceled"],
      organization: row.calendly_organization_uri,
      scope: row.calendly_user_uri ? "user" : "organization",
      signing_key: signingKey,
    };
    if (row.calendly_user_uri) body.user = row.calendly_user_uri;
    const result = await calendlyFetch(token, "/webhook_subscriptions", { method: "POST", body: JSON.stringify(body) });
    const sub = result?.resource;
    await supabaseAdmin.from("user_calendly_integrations").update({
      webhook_subscription_uri: sub?.uri ?? null,
      webhook_signing_key_encrypted: await encryptSecret(signingKey),
      webhook_scope: row.calendly_user_uri ? "user" : "organization",
      webhook_events: ["invitee.created", "invitee.canceled"],
      last_error: null,
    } as never).eq("user_id", context.userId);
    await auditLog({ organizationId: (await getOrgId()), actorUserId: context.userId, action: "calendly_user.webhook_create", entityType: "user_calendly_integrations", entityId: context.userId, newValues: { uri: sub?.uri, scope: row.calendly_user_uri ? "user" : "organization" } });
    return { ok: true, uri: sub?.uri };
  });

export const deleteMyCalendlyWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async ({ context }) => {
    const { data: row } = await supabaseAdmin.from("user_calendly_integrations")
      .select("webhook_subscription_uri").eq("user_id", context.userId).maybeSingle();
    if (!row?.webhook_subscription_uri) return { ok: true };
    const token = await getActiveUserToken(context.userId);
    const id = row.webhook_subscription_uri.split("/").pop();
    if (token) {
      try { await calendlyFetch(token, `/webhook_subscriptions/${id}`, { method: "DELETE" }); } catch { /* ignore */ }
    }
    await supabaseAdmin.from("user_calendly_integrations")
      .update({ webhook_subscription_uri: null, webhook_signing_key_encrypted: null } as never).eq("user_id", context.userId);
    await auditLog({ organizationId: (await getOrgId()), actorUserId: context.userId, action: "calendly_user.webhook_delete", entityType: "user_calendly_integrations", entityId: context.userId, oldValues: { uri: row.webhook_subscription_uri } });
    return { ok: true };
  });

export const disconnectMyCalendly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async ({ context }) => {
    await supabaseAdmin.from("user_calendly_integrations").delete().eq("user_id", context.userId);
    await auditLog({ organizationId: (await getOrgId()), actorUserId: context.userId, action: "calendly_user.disconnect", entityType: "user_calendly_integrations", entityId: context.userId });
    return { ok: true };
  });

// Admin overview: list all per-user integrations in the org
export const listOrgUserCalendlyIntegrations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async () => {
    const orgId = await getOrgId();
    const { data } = await supabaseAdmin.from("user_calendly_integrations")
      .select("user_id, calendly_user_email, calendly_scheduling_url, auth_method, is_connected, last_connected_at, webhook_subscription_uri, last_error")
      .eq("organization_id", orgId);
    if (!data?.length) return [];
    const ids = data.map((r) => r.user_id);
    const { data: profs } = await supabaseAdmin.from("profiles").select("id, email, full_name").in("id", ids);
    const map = new Map((profs ?? []).map((p) => [p.id, p]));
    return data.map((r) => ({ ...r, profile: map.get(r.user_id) ?? null }));
  });

// ============================================================
// Legacy ORG-level functions (kept for backward compat / fallback admin page)
// ============================================================

export const getCalendlyIntegration = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const orgId = await getOrgId();
    const origin = getTrustedOrigin();
    const { data } = await supabaseAdmin.from("calendly_integrations").select("*").eq("organization_id", orgId).maybeSingle();
    if (!data) return {
      oauth_redirect_uri: `${origin}/api/calendly/oauth/callback`,
      webhook_url: `${origin}/api/public/calendly-webhook`,
    };
    const d = data as any;
    return {
      id: d.id, auth_method: d.auth_method,
      has_pat: !!d.personal_access_token_encrypted,
      oauth_client_id: d.oauth_client_id,
      has_oauth_secret: !!d.oauth_client_secret_encrypted,
      has_oauth_token: !!d.oauth_access_token_encrypted,
      oauth_token_expires_at: data.oauth_token_expires_at,
      calendly_user_uri: data.calendly_user_uri,
      calendly_organization_uri: data.calendly_organization_uri,
      calendly_user_email: data.calendly_user_email,
      calendly_scheduling_url: data.calendly_scheduling_url,
      webhook_subscription_uri: data.webhook_subscription_uri,
      webhook_scope: data.webhook_scope, webhook_events: data.webhook_events,
      is_connected: data.is_connected, last_connected_at: data.last_connected_at, last_error: data.last_error,
      is_org_fallback: data.is_org_fallback ?? true,
      oauth_redirect_uri: `${origin}/api/calendly/oauth/callback`,
      webhook_url: `${origin}/api/public/calendly-webhook`,
    };
  });

export const savePersonalAccessToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .inputValidator((d) => z.object({ token: z.string().min(20) }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await getOrgId();
    const me = await calendlyFetch(data.token, "/users/me");
    const user = me?.resource;
    if (!user?.uri) throw new Error("Calendly /users/me lieferte keinen Nutzer zurück");
    const { error } = await supabaseAdmin.from("calendly_integrations").upsert({
      organization_id: orgId, auth_method: "pat",
      personal_access_token_encrypted: await encryptSecret(data.token),
      calendly_user_uri: user.uri, calendly_organization_uri: user.current_organization ?? null,
      calendly_user_email: user.email ?? null, calendly_scheduling_url: user.scheduling_url ?? null,
      is_connected: true, last_connected_at: new Date().toISOString(), last_error: null,
      updated_by: context.userId,
    } as never, { onConflict: "organization_id" });
    if (error) throw new Error(`DB-Speichern fehlgeschlagen: ${error.message}`);
    await auditLog({ organizationId: orgId, actorUserId: context.userId, action: "calendly_org.connect_pat", entityType: "calendly_integrations", entityId: orgId, newValues: { auth_method: "pat", email: user.email } });
    return { ok: true, email: user.email, scheduling_url: user.scheduling_url, user_uri: user.uri };
  });

export const testCalendlyConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const orgId = await getOrgId();
    try {
      const token = await getActiveOrgToken(orgId);
      if (!token) throw new Error("Calendly nicht konfiguriert");
      const me = await calendlyFetch(token, "/users/me");
      const user = me?.resource;
      if (!user?.uri) throw new Error("Keine Antwort von Calendly");
      await supabaseAdmin.from("calendly_integrations").update({
        is_connected: true, last_connected_at: new Date().toISOString(), last_error: null,
        calendly_user_email: user.email ?? null, calendly_user_uri: user.uri,
        calendly_organization_uri: user.current_organization ?? null,
        calendly_scheduling_url: user.scheduling_url ?? null,
      }).eq("organization_id", orgId);
      return { ok: true, email: user.email, scheduling_url: user.scheduling_url };
    } catch (e: any) {
      await supabaseAdmin.from("calendly_integrations")
        .update({ is_connected: false, last_error: e.message ?? String(e) }).eq("organization_id", orgId);
      throw e;
    }
  });

export const saveOAuthClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .inputValidator((d) => z.object({ client_id: z.string().min(5), client_secret: z.string().min(5) }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await getOrgId();
    await supabaseAdmin.from("calendly_integrations").upsert({
      organization_id: orgId, auth_method: "oauth",
      oauth_client_id: data.client_id,
      oauth_client_secret_encrypted: await encryptSecret(data.client_secret),
      updated_by: context.userId,
    } as never, { onConflict: "organization_id" });
    await auditLog({ organizationId: orgId, actorUserId: context.userId, action: "calendly_org.set_oauth_client", entityType: "calendly_integrations", entityId: orgId, newValues: { client_id: data.client_id } });
    return { ok: true };
  });

export const buildOAuthAuthorizeUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async ({ context }) => {
    const orgId = await getOrgId();
    const { data: row } = await supabaseAdmin.from("calendly_integrations")
      .select("oauth_client_id").eq("organization_id", orgId).maybeSingle();
    if (!row?.oauth_client_id) throw new Error("OAuth Client ID fehlt");
    const state = "org_" + crypto.randomBytes(16).toString("hex");
    await supabaseAdmin.from("oauth_states").insert({
      state, user_id: context.userId, organization_id: orgId, provider: "calendly",
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    const origin = getTrustedOrigin();
    const redirectUri = `${origin}/api/calendly/oauth/callback`;
    const url = new URL("https://auth.calendly.com/oauth/authorize");
    url.searchParams.set("client_id", row.oauth_client_id);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", CALENDLY_REQUIRED_SCOPES.join(" "));
    url.searchParams.set("state", state);
    return { url: url.toString(), redirect_uri: redirectUri };
  });

export const createCalendlyWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .inputValidator((d) => z.object({ callback_url: z.string().optional(), scope: z.enum(["user","organization"]).default("organization") }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await getOrgId();
    const token = await getActiveOrgToken(orgId);
    if (!token) throw new Error("Org-Calendly nicht verbunden");
    const { data: row } = await supabaseAdmin.from("calendly_integrations")
      .select("calendly_user_uri, calendly_organization_uri").eq("organization_id", orgId).maybeSingle();
    if (!row?.calendly_organization_uri) throw new Error("Calendly-Organisation unbekannt");
    const webhookScope = row.calendly_user_uri ? data.scope : "organization";
    const origin = getTrustedOrigin();
    const callbackUrl = `${origin}/api/public/calendly-webhook`.replace(/\s+/g, "");
    try { new URL(callbackUrl); } catch { throw new Error(`Webhook-URL ungültig: "${callbackUrl}"`); }
    const signingKey = crypto.randomBytes(32).toString("hex");
    const body: Record<string, unknown> = {
      url: callbackUrl, events: ["invitee.created", "invitee.canceled"],
      organization: row.calendly_organization_uri, scope: webhookScope, signing_key: signingKey,
    };
    if (webhookScope === "user") body.user = row.calendly_user_uri;
    const result = await calendlyFetch(token, "/webhook_subscriptions", { method: "POST", body: JSON.stringify(body) });
    const sub = result?.resource;
    await supabaseAdmin.from("calendly_integrations").update({
      webhook_subscription_uri: sub?.uri ?? null,
      webhook_signing_key_encrypted: await encryptSecret(signingKey),
      webhook_scope: webhookScope, webhook_events: ["invitee.created", "invitee.canceled"], last_error: null,
    } as never).eq("organization_id", orgId);
    await auditLog({ organizationId: orgId, actorUserId: context.userId, action: "calendly_org.webhook_create", entityType: "calendly_integrations", entityId: orgId, newValues: { uri: sub?.uri, scope: webhookScope } });
    return { ok: true, uri: sub?.uri };
  });

export const deleteCalendlyWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async ({ context }) => {
    const orgId = await getOrgId();
    const { data: row } = await supabaseAdmin.from("calendly_integrations")
      .select("webhook_subscription_uri").eq("organization_id", orgId).maybeSingle();
    if (!row?.webhook_subscription_uri) return { ok: true };
    const token = await getActiveOrgToken(orgId);
    const id = row.webhook_subscription_uri.split("/").pop();
    if (token) { try { await calendlyFetch(token, `/webhook_subscriptions/${id}`, { method: "DELETE" }); } catch { /* ignore */ } }
    await supabaseAdmin.from("calendly_integrations")
      .update({ webhook_subscription_uri: null, webhook_signing_key_encrypted: null } as never).eq("organization_id", orgId);
    await auditLog({ organizationId: orgId, actorUserId: context.userId, action: "calendly_org.webhook_delete", entityType: "calendly_integrations", entityId: orgId, oldValues: { uri: row.webhook_subscription_uri } });
    return { ok: true };
  });

export const disconnectCalendly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAal2])
  .handler(async ({ context }) => {
    const orgId = await getOrgId();
    await supabaseAdmin.from("calendly_integrations").update({
      personal_access_token_encrypted: null,
      oauth_access_token_encrypted: null,
      oauth_refresh_token_encrypted: null,
      oauth_token_expires_at: null,
      webhook_subscription_uri: null,
      webhook_signing_key_encrypted: null,
      is_connected: false,
    } as never).eq("organization_id", orgId);
    await auditLog({ organizationId: orgId, actorUserId: context.userId, action: "calendly_org.disconnect", entityType: "calendly_integrations", entityId: orgId });
    return { ok: true };
  });
