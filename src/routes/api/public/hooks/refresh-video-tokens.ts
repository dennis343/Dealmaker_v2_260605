// Cron-Endpoint: refresht Video-Integration-Tokens (Zoom/Google Meet),
import { checkCronAuth } from "@/lib/cron-auth.server";
// die innerhalb der nächsten 24 h ablaufen, und benachrichtigt Owner bei Fehler.
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { refreshIntegrationToken } from "@/lib/video-providers.server";

export const Route = createFileRoute("/api/public/hooks/refresh-video-tokens")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authErr = checkCronAuth(request);
        if (authErr) return authErr;

        const sb = supabaseAdmin;
        const horizon = new Date(Date.now() + 24 * 3600_000).toISOString();

        const { data: integs, error } = await sb
          .from("user_video_integrations")
          .select("id, user_id, organization_id, provider, access_token_encrypted, refresh_token_encrypted, token_expires_at, account_email, status, last_notified_expiry_at")
          .in("provider", ["zoom", "google_meet"])
          .lte("token_expires_at", horizon)
          .neq("status", "manual")
          .limit(200);

        if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });

        const results: any[] = [];
        for (const integ of integs ?? []) {
          const r = await refreshIntegrationToken(integ as any);
          results.push({ id: integ.id, provider: integ.provider, ok: r.ok, error: r.error });

          if (!r.ok) {
            // Owner benachrichtigen – aber nur 1× pro 24h
            const lastNotif = (integ as any).last_notified_expiry_at;
            const recently = lastNotif && Date.now() - new Date(lastNotif).getTime() < 24 * 3600_000;
            if (!recently) {
              await sb.from("notifications").insert({
                organization_id: integ.organization_id,
                user_id: integ.user_id,
                type: "system",
                title: `Video-Verbindung (${integ.provider}) abgelaufen`,
                body: "Bitte neu verbinden, damit Phasen-Automationen weiter Meeting-Links erzeugen können.",
                link: "/profile/video-integrations",
                entity_type: "user_video_integration",
                entity_id: integ.id,
              } as any);
              await sb.from("user_video_integrations")
                .update({ last_notified_expiry_at: new Date().toISOString() })
                .eq("id", integ.id);
            }
          }
        }
        return Response.json({ ok: true, processed: results.length, results });
      },
    },
  },
});
