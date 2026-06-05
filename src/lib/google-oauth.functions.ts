import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withSupabaseAuthHeaders } from "@/lib/supabase-auth-function-middleware";
import { getTrustedOrigin } from "@/lib/safe-origin.server";
import { auditLog } from "@/lib/audit.server";

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
  "openid",
].join(" ");

export const getGoogleOAuthUrl = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId, supabase } = context;

    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
    if (!clientId) {
      throw new Error("Google OAuth ist noch nicht konfiguriert. Bitte GOOGLE_OAUTH_CLIENT_ID hinterlegen.");
    }

    const { data: membership, error: mErr } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    if (mErr || !membership) throw new Error("Keine aktive Organisation");

    const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    await supabaseAdmin.from("oauth_states").insert({
      state,
      user_id: userId,
      organization_id: membership.organization_id,
      provider: "google",
    });

    const redirectUri = `${getTrustedOrigin()}/api/google-oauth/callback`;

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: SCOPES,
      access_type: "offline",
      prompt: "consent",
      state,
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` };
  });

export const disconnectGoogleOAuth = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId, supabase } = context;
    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle();
    if (!membership) throw new Error("Keine Organisation");

    await supabaseAdmin
      .from("user_connections")
      .update({
        google_oauth_refresh_token_encrypted: null,
        google_oauth_access_token_encrypted: null,
        google_oauth_expires_at: null,
        google_oauth_scope: null,
        google_oauth_email: null,
        email_status: "not_configured",
      })
      .eq("user_id", userId)
      .eq("organization_id", membership.organization_id);

    await supabaseAdmin
      .from("user_calendar_integrations")
      .delete()
      .eq("user_id", userId)
      .eq("provider", "google");
    await auditLog({ organizationId: membership.organization_id, actorUserId: userId, action: "google_oauth.disconnect", entityType: "user_connections", entityId: userId });
    return { ok: true };
  });

export const getMyGoogleCalendarStatus = createServerFn({ method: "POST" })
  .middleware([withSupabaseAuthHeaders, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { data } = await supabaseAdmin
      .from("user_calendar_integrations")
      .select("provider, account_email, is_connected, last_sync_at, last_error, token_expires_at")
      .eq("user_id", userId)
      .eq("provider", "google")
      .maybeSingle();
    return { integration: data ?? null };
  });
