import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getTrustedOrigin } from "@/lib/safe-origin.server";
import { encryptSecret, decryptSecret } from "@/lib/mail-crypto.server";

const CALENDLY_API = "https://api.calendly.com";
const ORG_SLUG = "anwalt";

export const Route = createFileRoute("/api/calendly/oauth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const err = url.searchParams.get("error");
        const origin = (() => { try { return getTrustedOrigin(); } catch { return url.origin; } })();
        if (err) return Response.redirect(`${origin}/settings/integrations?error=${encodeURIComponent(err)}`, 302);
        if (!code || !state) return new Response("Missing code/state", { status: 400 });

        const { data: org } = await supabaseAdmin.from("organizations").select("id").eq("slug", ORG_SLUG).single();
        if (!org) return new Response("Org missing", { status: 500 });

        // Burn state
        const { data: deletedState } = await supabaseAdmin
          .from("oauth_states").delete()
          .eq("state", state).eq("provider", "calendly").eq("organization_id", org.id)
          .select("expires_at, user_id").maybeSingle();
        if (!deletedState) return new Response("Invalid state", { status: 400 });
        if (deletedState.expires_at && new Date(deletedState.expires_at).getTime() < Date.now()) {
          return new Response("Expired state", { status: 400 });
        }

        // Org flow if state begins with "org_", otherwise user flow
        const isOrgFlow = state.startsWith("org_");
        const userId = deletedState.user_id;

        let clientId: string | null = null;
        let clientSecret: string | null = null;
        if (isOrgFlow) {
          const { data: row } = await supabaseAdmin.from("calendly_integrations")
            .select("oauth_client_id, oauth_client_secret_encrypted").eq("organization_id", org.id).maybeSingle();
          clientId = row?.oauth_client_id ?? null;
          clientSecret = await decryptSecret(row?.oauth_client_secret_encrypted ?? null);
        } else {
          const { data: row } = await supabaseAdmin.from("user_calendly_integrations")
            .select("oauth_client_id, oauth_client_secret_encrypted").eq("user_id", userId).maybeSingle();
          clientId = row?.oauth_client_id ?? null;
          clientSecret = await decryptSecret(row?.oauth_client_secret_encrypted ?? null);
        }
        if (!clientId || !clientSecret) return new Response("OAuth-Client nicht konfiguriert", { status: 400 });

        const redirectUri = `${origin}/api/calendly/oauth/callback`;
        const tokRes = await fetch(`${CALENDLY_API}/oauth/token`, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: clientId, client_secret: clientSecret,
            code, redirect_uri: redirectUri,
          }),
        });
        const tok = await tokRes.json();
        if (!tokRes.ok) {
          const msg = `Token-Tausch fehlgeschlagen: ${JSON.stringify(tok)}`;
          if (isOrgFlow) {
            await supabaseAdmin.from("calendly_integrations").update({ last_error: msg }).eq("organization_id", org.id);
            return Response.redirect(`${origin}/admin/calendly?error=token_exchange`, 302);
          } else {
            await supabaseAdmin.from("user_calendly_integrations").update({ last_error: msg }).eq("user_id", userId);
            return Response.redirect(`${origin}/settings/integrations?error=token_exchange`, 302);
          }
        }

        const meRes = await fetch(`${CALENDLY_API}/users/me`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
        const me = await meRes.json();
        const user = me?.resource;

        const updates = {
          oauth_access_token_encrypted: await encryptSecret(tok.access_token),
          oauth_refresh_token_encrypted: tok.refresh_token ? await encryptSecret(tok.refresh_token) : null,
          oauth_token_expires_at: new Date(Date.now() + (tok.expires_in ?? 3600) * 1000).toISOString(),
          calendly_user_uri: user?.uri ?? null,
          calendly_organization_uri: user?.current_organization ?? null,
          calendly_user_email: user?.email ?? null,
          calendly_scheduling_url: user?.scheduling_url ?? null,
          is_connected: true,
          last_connected_at: new Date().toISOString(),
          last_error: null,
        };

        if (isOrgFlow) {
          await supabaseAdmin.from("calendly_integrations").update(updates as never).eq("organization_id", org.id);
          return Response.redirect(`${origin}/admin/calendly?connected=1`, 302);
        } else {
          await supabaseAdmin.from("user_calendly_integrations")
            .upsert({ user_id: userId, organization_id: org.id, auth_method: "oauth", ...updates } as never, { onConflict: "user_id" });
          return Response.redirect(`${origin}/settings/integrations?connected=1`, 302);
        }
      },
    },
  },
});
