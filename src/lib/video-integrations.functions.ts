import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getTrustedOrigin } from "@/lib/safe-origin.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { withSupabaseAuthHeaders } from "@/lib/supabase-auth-function-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { auditLog } from "@/lib/audit.server";
import { createMeetingForIntegration } from "@/lib/video-providers.server";

const ZOOM_SCOPES = "meeting:write meeting:read user:read";
const GOOGLE_MEET_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/userinfo.email",
  "openid",
].join(" ");

async function activeOrg(supabase: any, userId: string) {
  const { data: m } = await supabase.from("organization_members").select("organization_id")
    .eq("user_id", userId).eq("status", "active").maybeSingle();
  if (!m) throw new Error("Keine aktive Organisation");
  return m.organization_id as string;
}

function buildRedirect(provider: "zoom" | "google_meet"): string {
  const origin = getTrustedOrigin();
  return `${origin}/api/video-oauth/${provider === "zoom" ? "zoom" : "google-meet"}-callback`;
}

export const listMyVideoIntegrations = createServerFn({ method: "GET" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase
      .from("user_video_integrations")
      .select("id, provider, account_email, status, is_default, manual_meeting_url, token_expires_at, last_checked_at, last_error, scopes")
      .eq("user_id", userId);
    return { integrations: data ?? [] };
  });

export const startVideoOAuth = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { provider: "zoom" | "google_meet" }) =>
    z.object({ provider: z.enum(["zoom", "google_meet"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const orgId = await activeOrg(supabase, userId);

    if (data.provider === "zoom") {
      const id = process.env.ZOOM_CLIENT_ID;
      if (!id) throw new Error("Zoom OAuth ist noch nicht konfiguriert. Bitte ZOOM_CLIENT_ID hinterlegen.");
      const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
      await supabaseAdmin.from("oauth_states").insert({ state, user_id: userId, organization_id: orgId, provider: "video_zoom" });
      const redirect = buildRedirect("zoom");
      const params = new URLSearchParams({
        response_type: "code", client_id: id, redirect_uri: redirect, state,
      });
      return { url: `https://zoom.us/oauth/authorize?${params.toString()}`, redirect_uri: redirect };
    }

    const gid = process.env.GOOGLE_OAUTH_CLIENT_ID;
    if (!gid) throw new Error("Google OAuth ist noch nicht konfiguriert. Bitte GOOGLE_OAUTH_CLIENT_ID hinterlegen.");
    const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    await supabaseAdmin.from("oauth_states").insert({ state, user_id: userId, organization_id: orgId, provider: "video_google_meet" });
    const redirect = buildRedirect("google_meet");
    const params = new URLSearchParams({
      client_id: gid, redirect_uri: redirect, response_type: "code",
      scope: GOOGLE_MEET_SCOPES, access_type: "offline", prompt: "consent", state,
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, redirect_uri: redirect };
  });

export const upsertManualVideoUrl = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { url: string | null }) =>
    z.object({ url: z.string().url().nullable() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const orgId = await activeOrg(supabase, userId);
    if (!data.url) {
      await supabaseAdmin.from("user_video_integrations")
        .delete().eq("user_id", userId).eq("provider", "manual");
      await auditLog({ organizationId: orgId, actorUserId: userId, action: "video.manual_clear", entityType: "user_video_integrations", entityId: userId });
      return { ok: true };
    }
    await supabaseAdmin.from("user_video_integrations").upsert({
      user_id: userId, organization_id: orgId, provider: "manual",
      manual_meeting_url: data.url, status: "active", account_email: null,
    }, { onConflict: "user_id,provider" });
    await auditLog({ organizationId: orgId, actorUserId: userId, action: "video.manual_set", entityType: "user_video_integrations", entityId: userId, newValues: { url: data.url } });
    return { ok: true };
  });

export const setDefaultVideoIntegration = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabaseAdmin.from("user_video_integrations")
      .update({ is_default: true }).eq("id", data.id).eq("user_id", userId);
    if (error) throw error;
    try { const orgId = await activeOrg(supabase, userId); await auditLog({ organizationId: orgId, actorUserId: userId, action: "video.set_default", entityType: "user_video_integrations", entityId: data.id }); } catch {}
    return { ok: true };
  });

export const disconnectVideoIntegration = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: existing } = await supabaseAdmin.from("user_video_integrations")
      .select("provider, account_email, organization_id").eq("id", data.id).eq("user_id", userId).maybeSingle();
    const { error } = await supabaseAdmin.from("user_video_integrations")
      .delete().eq("id", data.id).eq("user_id", userId);
    if (error) throw error;
    try {
      const orgId = (existing as any)?.organization_id ?? await activeOrg(supabase, userId);
      await auditLog({ organizationId: orgId, actorUserId: userId, action: "video.disconnect", entityType: "user_video_integrations", entityId: data.id, oldValues: existing as any });
    } catch {}
    return { ok: true };
  });

export const testVideoIntegration = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { data: integ } = await supabaseAdmin.from("user_video_integrations")
      .select("*").eq("id", data.id).eq("user_id", userId).maybeSingle();
    if (!integ) throw new Error("Integration nicht gefunden");
    if (integ.provider === "manual") {
      return { ok: !!integ.manual_meeting_url, url: integ.manual_meeting_url };
    }
    const result = await createMeetingForIntegration(integ as any, {
      topic: "Test-Termin (wird nicht versendet)",
      startTime: new Date(Date.now() + 24 * 3600_000).toISOString(),
      durationMinutes: 15,
    });
    return result;
  });

export const listOrgVideoIntegrations = createServerFn({ method: "GET" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const orgId = await activeOrg(supabase, userId);
    const { data } = await supabase
      .from("user_video_integrations_admin")
      .select("id, user_id, provider, account_email, status, is_default, has_access_token, has_manual_url, last_checked_at, last_error, token_expires_at")
      .eq("organization_id", orgId);
    const userIds = [...new Set((data ?? []).map((r: any) => r.user_id).filter(Boolean))];
    const { data: profiles } = userIds.length
      ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds)
      : { data: [] as any[] };
    const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));
    return { rows: (data ?? []).map((r: any) => ({ ...r, user: byId.get(r.user_id) ?? null })) };
  });
