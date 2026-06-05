// Edge Function: sync-mailbox
// Minimal IMAP poller: fetches recent INBOX headers and matches them by
// the From: address to existing contacts, recording results in
// email_messages + email_sync_runs and updating the user's deal timestamps.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { decryptSecret } from "../_shared/mail-crypto.ts";
import { safeUpstreamError } from "../_shared/safe-error.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

const MAX_MESSAGES = 30;
const SINCE_DAYS = 14;

function parseFrom(raw: string): { email: string; name: string } {
  // Examples: '"John Doe" <john@x.de>' or '<john@x.de>' or 'john@x.de'
  const m = raw.match(/<([^>]+)>/);
  if (m) {
    const name = raw.replace(m[0], "").replace(/"/g, "").trim();
    return { email: m[1].trim().toLowerCase(), name };
  }
  return { email: raw.trim().toLowerCase(), name: "" };
}

async function readAll(reader: ReadableStreamDefaultReader<Uint8Array>, dec: TextDecoder, tag: string, timeoutMs = 15000): Promise<string> {
  let buf = "";
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) buf += dec.decode(value, { stream: true });
    // tagged completion line
    const re = new RegExp(`(^|\\r\\n)${tag} (OK|NO|BAD)[^\\r]*\\r\\n`);
    if (re.test(buf)) return buf;
  }
  return buf;
}

type ImapHeader = { uid: string; from: string; subject: string; date: string; messageId: string };

function parseHeaders(blob: string): ImapHeader[] {
  const out: ImapHeader[] = [];
  // Split by FETCH responses. Each starts with "* <n> FETCH"
  const parts = blob.split(/\* \d+ FETCH /);
  for (const p of parts.slice(1)) {
    const uidM = p.match(/UID (\d+)/i);
    const headerM = p.match(/\}\r?\n([\s\S]*?)\r?\n\)/);
    if (!uidM || !headerM) continue;
    const headerBlock = headerM[1];
    const get = (n: string) => {
      const re = new RegExp(`^${n}:\\s*(.*(?:\\r?\\n[ \\t].*)*)`, "im");
      const m = headerBlock.match(re);
      return m ? m[1].replace(/\r?\n[ \t]+/g, " ").trim() : "";
    };
    out.push({
      uid: uidM[1],
      from: get("From"),
      subject: get("Subject"),
      date: get("Date"),
      messageId: get("Message-ID") || get("Message-Id"),
    });
  }
  return out;
}

async function fetchMailHeaders(host: string, port: number, username: string, password: string): Promise<ImapHeader[]> {
  // M-2: CRLF/NUL in user/passwort würde Protokoll-Injection erlauben.
  if (/[\r\n\0]/.test(username) || /[\r\n\0]/.test(password)) {
    throw new Error("imap credentials contain CR/LF/NUL");
  }
  const conn = await Deno.connectTls({ hostname: host, port });
  const reader = conn.readable.getReader();
  const writer = conn.writable.getWriter();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  try {
    // greeting
    await reader.read();
    const send = async (line: string, tag: string) => {
      await writer.write(enc.encode(line));
      return readAll(reader, dec, tag);
    };
    await send(`a1 LOGIN "${username.replace(/"/g, '\\"')}" "${password.replace(/"/g, '\\"')}"\r\n`, "a1");
    await send(`a2 SELECT INBOX\r\n`, "a2");
    const since = new Date(Date.now() - SINCE_DAYS * 86400_000);
    const monthShort = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][since.getUTCMonth()];
    const sinceStr = `${since.getUTCDate()}-${monthShort}-${since.getUTCFullYear()}`;
    const search = await send(`a3 UID SEARCH SINCE ${sinceStr}\r\n`, "a3");
    const m = search.match(/\* SEARCH([^\r]*)\r/);
    const uids = (m?.[1] ?? "").trim().split(/\s+/).filter(Boolean);
    if (uids.length === 0) return [];
    const recent = uids.slice(-MAX_MESSAGES);
    const fetchResp = await send(
      `a4 UID FETCH ${recent.join(",")} (UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)])\r\n`,
      "a4",
    );
    try { await writer.write(enc.encode("a5 LOGOUT\r\n")); } catch { /* */ }
    return parseHeaders(fetchResp);
  } finally {
    try { reader.releaseLock(); } catch { /* */ }
    try { writer.releaseLock(); } catch { /* */ }
    try { conn.close(); } catch { /* */ }
  }
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") return preflight(corsHeaders);

  const SR_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const SB_URL = Deno.env.get("SUPABASE_URL")!;
  const auth = req.headers.get("authorization") ?? "";
  const sb = createClient(SB_URL, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) {
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const admin = createClient(SB_URL, SR_KEY);

  const { data: m } = await admin.from("organization_members").select("organization_id").eq("user_id", u.user.id).eq("status", "active").maybeSingle();
  if (!m?.organization_id) {
    return new Response(JSON.stringify({ error: "no_active_org" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const orgId = m.organization_id;

  const { data: conn } = await admin
    .from("user_connections")
    .select("email_address, email_imap_host, email_imap_port, imap_password_encrypted, smtp_username")
    .eq("user_id", u.user.id).eq("organization_id", orgId).maybeSingle();

  if (!conn?.email_imap_host || !conn?.email_address) {
    return new Response(JSON.stringify({ error: "imap_not_configured" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const password = await decryptSecret(conn.imap_password_encrypted, SR_KEY);
  if (!password) {
    return new Response(JSON.stringify({ error: "imap_password_missing" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // Create run
  const { data: run } = await admin.from("email_sync_runs")
    .insert({ user_id: u.user.id, organization_id: orgId, status: "running", trigger: "manual" })
    .select("id").single();
  const runId = run!.id as string;

  let processed = 0, matched = 0;
  try {
    const headers = await fetchMailHeaders(
      conn.email_imap_host,
      conn.email_imap_port ?? 993,
      conn.smtp_username || conn.email_address,
      password,
    );

    for (const h of headers) {
      processed++;
      const { email, name } = parseFrom(h.from);
      if (!email) continue;

      const { data: contact } = await admin
        .from("contacts")
        .select("id")
        .eq("organization_id", orgId)
        .eq("email_normalized", email)
        .is("deleted_at", null)
        .maybeSingle();

      let dealId: string | null = null;
      if (contact) {
        const { data: deal } = await admin
          .from("deals")
          .select("id")
          .eq("organization_id", orgId)
          .eq("contact_id", contact.id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        dealId = deal?.id ?? null;
        matched++;

        const receivedAt = h.date ? new Date(h.date) : new Date();
        if (!isNaN(receivedAt.getTime()) && dealId) {
          await admin.from("deals").update({
            last_successful_contact_at: receivedAt.toISOString(),
          }).eq("id", dealId);
        }
      }

      await admin.from("email_messages").upsert({
        organization_id: orgId,
        user_id: u.user.id,
        sync_run_id: runId,
        external_uid: h.uid,
        message_id: h.messageId || `${runId}-${h.uid}`,
        from_email: email,
        from_name: name || null,
        subject: h.subject || null,
        received_at: h.date ? new Date(h.date).toISOString() : null,
        matched_contact_id: contact?.id ?? null,
        matched_deal_id: dealId,
        matched: !!contact,
        snippet: null,
      }, { onConflict: "user_id,message_id", ignoreDuplicates: true });
    }

    await admin.from("email_sync_runs").update({
      status: "success", finished_at: new Date().toISOString(),
      processed_count: processed, matched_count: matched,
    }).eq("id", runId);

    await admin.from("user_connections").update({
      last_sync_at: new Date().toISOString(),
      last_sync_status: "success",
      last_sync_error: null,
      last_sync_processed: processed,
      last_sync_matched: matched,
    }).eq("user_id", u.user.id).eq("organization_id", orgId);

    return new Response(JSON.stringify({ ok: true, processed, matched, run_id: runId }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = (e as Error).message ?? String(e);
    await admin.from("email_sync_runs").update({
      status: "error", finished_at: new Date().toISOString(),
      processed_count: processed, matched_count: matched, error_message: msg,
    }).eq("id", runId);
    await admin.from("user_connections").update({
      last_sync_at: new Date().toISOString(),
      last_sync_status: "error",
      last_sync_error: msg,
      last_sync_processed: processed,
      last_sync_matched: matched,
    }).eq("user_id", u.user.id).eq("organization_id", orgId);
    return safeUpstreamError(e, "sync-mailbox", corsHeaders);
  }
});
