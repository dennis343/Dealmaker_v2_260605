import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { encryptSecret } from "@/lib/mail-crypto.server";

export const Route = createFileRoute("/api/video-oauth/google-meet-callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const err = url.searchParams.get("error");
        const back = `${url.origin}/profile/video-integrations`;
        if (err) return Response.redirect(`${back}?google_error=${encodeURIComponent(err)}`, 302);
        if (!code || !state) return Response.redirect(`${back}?google_error=missing_params`, 302);

        const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
        const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
        if (!id || !secret) return Response.redirect(`${back}?google_error=not_configured`, 302);

        const { data: st } = await supabaseAdmin.from("oauth_states")
          .select("user_id, organization_id, expires_at")
          .eq("state", state).eq("provider", "video_google_meet").maybeSingle();
        if (!st) return Response.redirect(`${back}?google_error=invalid_state`, 302);
        await supabaseAdmin.from("oauth_states").delete().eq("state", state);
        if (st.expires_at && new Date(st.expires_at).getTime() < Date.now()) {
          return Response.redirect(`${back}?google_error=state_expired`, 302);
        }

        const redirect = `${url.origin}/api/video-oauth/google-meet-callback`;
        const tokRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code, client_id: id, client_secret: secret,
            redirect_uri: redirect, grant_type: "authorization_code",
          }),
        });
        const tok = await tokRes.json();
        if (!tokRes.ok || !tok.access_token) {
          return Response.redirect(`${back}?google_error=token_exchange`, 302);
        }
        const meRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
          headers: { Authorization: `Bearer ${tok.access_token}` },
        });
        const me = meRes.ok ? await meRes.json() : {};
        const email = me?.email ?? null;
        const expiresAt = new Date(Date.now() + (tok.expires_in ?? 3600) * 1000).toISOString();

        await supabaseAdmin.from("user_video_integrations").upsert({
          user_id: st.user_id, organization_id: st.organization_id,
          provider: "google_meet", account_email: email,
          access_token_encrypted: await encryptSecret(tok.access_token),
          refresh_token_encrypted: tok.refresh_token ? await encryptSecret(tok.refresh_token) : null,
          token_expires_at: expiresAt, scopes: (tok.scope ?? "").split(" "),
          status: "active", last_error: null, last_checked_at: new Date().toISOString(),
        }, { onConflict: "user_id,provider" });

        return Response.redirect(`${back}?google_connected=1`, 302);
      },
    },
  },
});
