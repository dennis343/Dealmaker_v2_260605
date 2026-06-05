import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getTrustedOrigin } from "@/lib/safe-origin.server";
import { encryptSecret } from "@/lib/mail-crypto.server";

export const Route = createFileRoute("/api/google-oauth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const err = url.searchParams.get("error");
        const origin = (() => { try { return getTrustedOrigin(); } catch { return url.origin; } })();
        const back = `${origin}/profile?tab=verbindungen`;

        if (err) return Response.redirect(`${back}&google_error=${encodeURIComponent(err)}`, 302);
        if (!code || !state) return Response.redirect(`${back}&google_error=missing_params`, 302);

        const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
        const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
        if (!clientId || !clientSecret) {
          return Response.redirect(`${back}&google_error=not_configured`, 302);
        }

        // Validate state (and burn it)
        const { data: st } = await supabaseAdmin
          .from("oauth_states")
          .select("user_id, organization_id, expires_at")
          .eq("state", state)
          .eq("provider", "google")
          .maybeSingle();
        if (!st) return Response.redirect(`${back}&google_error=invalid_state`, 302);
        await supabaseAdmin.from("oauth_states").delete().eq("state", state);
        if (new Date(st.expires_at).getTime() < Date.now()) {
          return Response.redirect(`${back}&google_error=state_expired`, 302);
        }

        const redirectUri = `${origin}/api/google-oauth/callback`;
        const tokRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
          }),
        });
        const tok = await tokRes.json();
        if (!tokRes.ok || !tok.access_token) {
          return Response.redirect(`${back}&google_error=token_exchange`, 302);
        }

        // Fetch email from userinfo
        const meRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
          headers: { Authorization: `Bearer ${tok.access_token}` },
        });
        const me = await meRes.json();
        const email = me?.email ?? null;

        const expiresAt = new Date(Date.now() + (tok.expires_in ?? 3600) * 1000).toISOString();

        const accessTokenEnc = await encryptSecret(tok.access_token);
        const refreshTokenEnc = tok.refresh_token ? await encryptSecret(tok.refresh_token) : null;

        await supabaseAdmin
          .from("user_connections")
          .upsert(
            {
              user_id: st.user_id,
              organization_id: st.organization_id,
              email_provider: "google",
              email_address: email,
              google_oauth_access_token_encrypted: accessTokenEnc,
              google_oauth_refresh_token_encrypted: refreshTokenEnc,
              google_oauth_expires_at: expiresAt,
              google_oauth_scope: tok.scope ?? null,
              google_oauth_email: email,
              email_status: "connected",
            } as never,
            { onConflict: "user_id,organization_id" },
          );

        // Mirror Google Calendar tokens into per-user calendar integrations
        const scope = (tok.scope as string) ?? "";
        if (scope.includes("calendar")) {
          await supabaseAdmin
            .from("user_calendar_integrations")
            .upsert(
              {
                user_id: st.user_id,
                organization_id: st.organization_id,
                provider: "google",
                access_token_encrypted: accessTokenEnc,
                refresh_token_encrypted: refreshTokenEnc,
                token_expires_at: expiresAt,
                account_email: email,
                calendar_id: "primary",
                is_connected: true,
                last_error: null,
              } as never,
              { onConflict: "user_id,provider" },
            );
        }

        return Response.redirect(`${back}&google_connected=1`, 302);
      },
    },
  },
});
