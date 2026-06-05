// Server-only helper to dispatch a Web Push to all subscriptions of a user.
// Uses `web-push` (Node API; works on Cloudflare Workers via nodejs_compat).
import webpush from "web-push";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:support@example.com";
  if (!pub || !priv) throw new Error("VAPID keys not configured");
  webpush.setVapidDetails(subject, pub, priv);
  configured = true;
}

export type PushPayload = {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
  caseId?: string | null;
  callId?: string | null;
};

/** Send a push to every subscription for the given user. Best-effort. */
export async function sendPushToUser(userId: string, payload: PushPayload) {
  try {
    // Check user preference first.
    const { data: pref } = await supabaseAdmin
      .from("user_notification_prefs")
      .select("push_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (pref && pref.push_enabled === false) return { sent: 0, skipped: true };

    ensureConfigured();
    const { data: subs } = await supabaseAdmin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", userId);
    if (!subs || subs.length === 0) return { sent: 0 };

    const body = JSON.stringify(payload);
    let sent = 0;
    const toDelete: string[] = [];
    await Promise.all(subs.map(async (s: any) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          { TTL: 60 },
        );
        sent++;
      } catch (err: any) {
        const code = err?.statusCode;
        if (code === 404 || code === 410) toDelete.push(s.endpoint);
        console.error("[push] send failed", code, err?.body);
      }
    }));
    if (toDelete.length) {
      await supabaseAdmin.from("push_subscriptions").delete().in("endpoint", toDelete);
    }
    return { sent };
  } catch (err) {
    console.error("[push] sendPushToUser error", err);
    return { sent: 0, error: String(err) };
  }
}
