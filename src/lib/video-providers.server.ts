// Video-Meeting Provider Helper (Zoom + Google Meet).
// Server-only – nutzt verschlüsselte Tokens aus user_video_integrations.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { decryptSecret, encryptSecret } from "@/lib/mail-crypto.server";

export type VideoMeetingResult = {
  ok: boolean;
  url?: string;
  external_id?: string;
  error?: string;
};

type Integration = {
  id: string;
  user_id: string;
  organization_id: string;
  provider: string;
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  token_expires_at: string | null;
  account_email: string | null;
};

async function refreshZoomToken(integ: Integration): Promise<string | null> {
  const refresh = await decryptSecret(integ.refresh_token_encrypted);
  if (!refresh) return null;
  const id = process.env.ZOOM_CLIENT_ID;
  const secret = process.env.ZOOM_CLIENT_SECRET;
  if (!id || !secret) return null;
  const basic = btoa(`${id}:${secret}`);
  const res = await fetch("https://zoom.us/oauth/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }),
  });
  if (!res.ok) {
    await supabaseAdmin.from("user_video_integrations").update({
      status: "expired", last_error: `refresh_failed: ${res.status}`, last_checked_at: new Date().toISOString(),
    }).eq("id", integ.id);
    return null;
  }
  const tok = await res.json();
  const expiresAt = new Date(Date.now() + (tok.expires_in ?? 3600) * 1000).toISOString();
  await supabaseAdmin.from("user_video_integrations").update({
    access_token_encrypted: await encryptSecret(tok.access_token),
    refresh_token_encrypted: tok.refresh_token ? await encryptSecret(tok.refresh_token) : integ.refresh_token_encrypted,
    token_expires_at: expiresAt,
    status: "active",
    last_error: null,
    last_checked_at: new Date().toISOString(),
  }).eq("id", integ.id);
  return tok.access_token;
}

async function refreshGoogleToken(integ: Integration): Promise<string | null> {
  const refresh = await decryptSecret(integ.refresh_token_encrypted);
  if (!refresh) return null;
  const id = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const secret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!id || !secret) return null;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token", refresh_token: refresh,
      client_id: id, client_secret: secret,
    }),
  });
  if (!res.ok) {
    await supabaseAdmin.from("user_video_integrations").update({
      status: "expired", last_error: `refresh_failed: ${res.status}`, last_checked_at: new Date().toISOString(),
    }).eq("id", integ.id);
    return null;
  }
  const tok = await res.json();
  const expiresAt = new Date(Date.now() + (tok.expires_in ?? 3600) * 1000).toISOString();
  await supabaseAdmin.from("user_video_integrations").update({
    access_token_encrypted: await encryptSecret(tok.access_token),
    token_expires_at: expiresAt,
    status: "active",
    last_error: null,
    last_checked_at: new Date().toISOString(),
  }).eq("id", integ.id);
  return tok.access_token;
}

async function getValidAccessToken(integ: Integration): Promise<string | null> {
  const exp = integ.token_expires_at ? new Date(integ.token_expires_at).getTime() : 0;
  if (exp - 60_000 > Date.now()) {
    const t = await decryptSecret(integ.access_token_encrypted);
    if (t) return t;
  }
  if (integ.provider === "zoom") return refreshZoomToken(integ);
  if (integ.provider === "google_meet") return refreshGoogleToken(integ);
  return null;
}

/** Proaktiver Refresh – wird vom Cron-Job genutzt. */
export async function refreshIntegrationToken(integ: Integration): Promise<{ ok: boolean; error?: string }> {
  if (integ.provider === "manual") return { ok: true };
  try {
    const tok = integ.provider === "zoom"
      ? await refreshZoomToken(integ)
      : integ.provider === "google_meet" ? await refreshGoogleToken(integ) : null;
    if (!tok) return { ok: false, error: "refresh_failed" };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e) };
  }
}

export async function createZoomMeeting(
  integ: Integration, opts: { topic: string; startTime?: string; durationMinutes?: number },
): Promise<VideoMeetingResult> {
  const token = await getValidAccessToken(integ);
  if (!token) return { ok: false, error: "no_valid_token" };
  const res = await fetch("https://api.zoom.us/v2/users/me/meetings", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: opts.topic,
      type: opts.startTime ? 2 : 1,
      start_time: opts.startTime,
      duration: opts.durationMinutes ?? 30,
      settings: { join_before_host: true, waiting_room: false },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    await supabaseAdmin.from("user_video_integrations").update({
      last_error: `create_meeting_failed: ${res.status}`, last_checked_at: new Date().toISOString(),
    }).eq("id", integ.id);
    return { ok: false, error: `zoom_${res.status}: ${body.slice(0, 200)}` };
  }
  const m = await res.json();
  return { ok: true, url: m.join_url, external_id: String(m.id) };
}

export async function createGoogleMeet(
  integ: Integration, opts: { topic: string; startTime?: string; durationMinutes?: number; attendeeEmail?: string },
): Promise<VideoMeetingResult> {
  const token = await getValidAccessToken(integ);
  if (!token) return { ok: false, error: "no_valid_token" };
  const start = opts.startTime ? new Date(opts.startTime) : new Date(Date.now() + 24 * 3600_000);
  const end = new Date(start.getTime() + (opts.durationMinutes ?? 30) * 60_000);
  const requestId = crypto.randomUUID();
  const body = {
    summary: opts.topic,
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    attendees: opts.attendeeEmail ? [{ email: opts.attendeeEmail }] : [],
    conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } },
  };
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=none",
    { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  if (!res.ok) {
    const t = await res.text();
    await supabaseAdmin.from("user_video_integrations").update({
      last_error: `create_meeting_failed: ${res.status}`, last_checked_at: new Date().toISOString(),
    }).eq("id", integ.id);
    return { ok: false, error: `google_${res.status}: ${t.slice(0, 200)}` };
  }
  const ev = await res.json();
  const url = ev.hangoutLink ?? ev.conferenceData?.entryPoints?.find((e: any) => e.entryPointType === "video")?.uri;
  if (!url) return { ok: false, error: "no_meet_url" };
  return { ok: true, url, external_id: ev.id };
}

export async function createMeetingForIntegration(
  integration: Integration, opts: { topic: string; startTime?: string; durationMinutes?: number; attendeeEmail?: string },
): Promise<VideoMeetingResult> {
  if (integration.provider === "zoom") return createZoomMeeting(integration, opts);
  if (integration.provider === "google_meet") return createGoogleMeet(integration, opts);
  return { ok: false, error: "unsupported_provider" };
}
