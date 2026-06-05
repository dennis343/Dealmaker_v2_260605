// Edge Function: test-mail-connection
// Performs a lightweight protocol-level test against IMAP and SMTP servers.
// IMAP: TLS connect, read greeting, send LOGIN (if creds provided), LOGOUT.
// SMTP: TCP connect, read greeting, EHLO, STARTTLS (if available) + EHLO, optional AUTH LOGIN, QUIT.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { decryptSecret } from "../_shared/mail-crypto.ts";
import { safeUpstreamError } from "../_shared/safe-error.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

type Body = {
  imap?: { host: string; port: number; username?: string; password?: string; tls?: boolean };
  smtp?: { host: string; port: number; username?: string; password?: string; starttls?: boolean };
};

// CRLF / NUL Injection in IMAP-LOGIN / SMTP-AUTH-LOGIN würde dem Angreifer
// erlauben, beliebige Protokollkommandos einzuschleusen ("a1 LOGIN x\r\nb2 ...").
const CRLF_NUL = /[\r\n\0]/;
function assertNoCrlf(label: string, ...values: Array<string | undefined>): void {
  for (const v of values) {
    if (typeof v === "string" && CRLF_NUL.test(v)) {
      throw new Error(`${label}: CR/LF/NUL nicht erlaubt`);
    }
  }
}

async function readLine(reader: ReadableStreamDefaultReader<Uint8Array>, decoder: TextDecoder, timeoutMs = 7000): Promise<string> {
  const t = setTimeout(() => reader.cancel("timeout"), timeoutMs);
  let buf = "";
  try {
    while (!buf.includes("\n")) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) buf += decoder.decode(value, { stream: true });
    }
    return buf;
  } finally {
    clearTimeout(t);
  }
}

async function testImap(cfg: NonNullable<Body["imap"]>): Promise<{ ok: boolean; message: string }> {
  let conn: Deno.Conn | null = null;
  try {
    conn = cfg.tls === false
      ? await Deno.connect({ hostname: cfg.host, port: cfg.port })
      : await Deno.connectTls({ hostname: cfg.host, port: cfg.port });
    const reader = conn.readable.getReader();
    const writer = conn.writable.getWriter();
    const dec = new TextDecoder();
    const enc = new TextEncoder();

    const greet = await readLine(reader, dec);
    if (!greet.startsWith("* OK")) {
      reader.releaseLock(); writer.releaseLock();
      return { ok: false, message: `Unerwartete Begrüßung: ${greet.trim().slice(0, 120)}` };
    }
    if (cfg.username && cfg.password) {
      const tag = "a1";
      await writer.write(enc.encode(`${tag} LOGIN "${cfg.username.replace(/"/g, '\\"')}" "${cfg.password.replace(/"/g, '\\"')}"\r\n`));
      let line = "";
      while (true) {
        line = await readLine(reader, dec);
        if (!line) break;
        if (line.startsWith(`${tag} `)) break;
      }
      const ok = line.startsWith(`${tag} OK`);
      try { await writer.write(enc.encode("a2 LOGOUT\r\n")); } catch { /* ignore */ }
      reader.releaseLock(); writer.releaseLock();
      return ok
        ? { ok: true, message: `Login erfolgreich (${cfg.host}:${cfg.port})` }
        : { ok: false, message: `Login abgelehnt: ${line.trim().slice(0, 200)}` };
    }
    reader.releaseLock(); writer.releaseLock();
    return { ok: true, message: `Server erreichbar, Begrüßung OK (kein Login getestet)` };
  } catch (e) {
    return { ok: false, message: `Verbindung fehlgeschlagen: ${(e as Error).message}` };
  } finally {
    try { conn?.close(); } catch { /* ignore */ }
  }
}

async function testSmtp(cfg: NonNullable<Body["smtp"]>): Promise<{ ok: boolean; message: string }> {
  let conn: Deno.Conn | null = null;
  try {
    const initialTls = cfg.port === 465;
    conn = initialTls
      ? await Deno.connectTls({ hostname: cfg.host, port: cfg.port })
      : await Deno.connect({ hostname: cfg.host, port: cfg.port });
    let reader = conn.readable.getReader();
    let writer = conn.writable.getWriter();
    const dec = new TextDecoder();
    const enc = new TextEncoder();

    const greet = await readLine(reader, dec);
    if (!greet.startsWith("220")) {
      reader.releaseLock(); writer.releaseLock();
      return { ok: false, message: `Unerwartete SMTP-Begrüßung: ${greet.trim().slice(0, 120)}` };
    }
    await writer.write(enc.encode("EHLO lovable.test\r\n"));
    let ehlo = "";
    while (true) {
      const l = await readLine(reader, dec);
      ehlo += l;
      if (/^\d{3} /.test(l)) break;
      if (!l) break;
    }
    if (!ehlo.startsWith("250")) {
      reader.releaseLock(); writer.releaseLock();
      return { ok: false, message: `EHLO abgelehnt: ${ehlo.trim().slice(0, 200)}` };
    }

    if (!initialTls && cfg.starttls !== false && /STARTTLS/i.test(ehlo)) {
      await writer.write(enc.encode("STARTTLS\r\n"));
      const r = await readLine(reader, dec);
      if (!r.startsWith("220")) {
        reader.releaseLock(); writer.releaseLock();
        return { ok: false, message: `STARTTLS abgelehnt: ${r.trim().slice(0, 200)}` };
      }
      reader.releaseLock(); writer.releaseLock();
      // Upgrade socket
      // @ts-ignore - startTls is supported in Deno deploy/edge
      conn = await Deno.startTls(conn, { hostname: cfg.host });
      reader = conn.readable.getReader();
      writer = conn.writable.getWriter();
      await writer.write(enc.encode("EHLO lovable.test\r\n"));
      let ehlo2 = "";
      while (true) {
        const l = await readLine(reader, dec);
        ehlo2 += l;
        if (/^\d{3} /.test(l)) break;
        if (!l) break;
      }
      if (!ehlo2.startsWith("250")) {
        reader.releaseLock(); writer.releaseLock();
        return { ok: false, message: `EHLO nach STARTTLS abgelehnt` };
      }
    }

    if (cfg.username && cfg.password) {
      await writer.write(enc.encode("AUTH LOGIN\r\n"));
      const r1 = await readLine(reader, dec);
      if (!r1.startsWith("334")) {
        try { await writer.write(enc.encode("QUIT\r\n")); } catch { /* */ }
        reader.releaseLock(); writer.releaseLock();
        return { ok: false, message: `AUTH LOGIN nicht unterstützt: ${r1.trim().slice(0, 200)}` };
      }
      await writer.write(enc.encode(btoa(cfg.username) + "\r\n"));
      const r2 = await readLine(reader, dec);
      if (!r2.startsWith("334")) {
        reader.releaseLock(); writer.releaseLock();
        return { ok: false, message: `Username abgelehnt: ${r2.trim().slice(0, 200)}` };
      }
      await writer.write(enc.encode(btoa(cfg.password) + "\r\n"));
      const r3 = await readLine(reader, dec);
      try { await writer.write(enc.encode("QUIT\r\n")); } catch { /* */ }
      reader.releaseLock(); writer.releaseLock();
      return r3.startsWith("235")
        ? { ok: true, message: `AUTH LOGIN erfolgreich (${cfg.host}:${cfg.port})` }
        : { ok: false, message: `AUTH LOGIN abgelehnt: ${r3.trim().slice(0, 200)}` };
    }

    try { await writer.write(enc.encode("QUIT\r\n")); } catch { /* */ }
    reader.releaseLock(); writer.releaseLock();
    return { ok: true, message: `Server erreichbar, EHLO OK (kein Login getestet)` };
  } catch (e) {
    return { ok: false, message: `Verbindung fehlgeschlagen: ${(e as Error).message}` };
  } finally {
    try { conn?.close(); } catch { /* ignore */ }
  }
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") return preflight(corsHeaders);

  try {
    const auth = req.headers.get("authorization") ?? "";
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: auth } } },
    );
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) {
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body: Body = await req.json();

    // M-2: CRLF/NUL in user-controlled SMTP/IMAP-Feldern verbieten.
    if (body.imap) assertNoCrlf("imap", body.imap.host, body.imap.username, body.imap.password);
    if (body.smtp) assertNoCrlf("smtp", body.smtp.host, body.smtp.username, body.smtp.password);

    // Backfill credentials from encrypted storage when not supplied
    const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, SR);
    const { data: m } = await admin.from("organization_members").select("organization_id").eq("user_id", u.user.id).eq("status", "active").maybeSingle();
    if (m?.organization_id) {
      const { data: stored } = await admin
        .from("user_connections")
        .select("imap_password_encrypted, smtp_password_encrypted, smtp_username, email_address, email_imap_host, email_smtp_host")
        .eq("user_id", u.user.id).eq("organization_id", m.organization_id).maybeSingle();
      if (stored) {
        if (body.imap && !body.imap.password) body.imap.password = (await decryptSecret(stored.imap_password_encrypted, SR)) ?? undefined;
        if (body.smtp && !body.smtp.password) body.smtp.password = (await decryptSecret(stored.smtp_password_encrypted, SR)) ?? undefined;
        if (body.smtp && !body.smtp.username) body.smtp.username = stored.smtp_username || stored.email_address || undefined;

        // M-2: Host-Pinning — wenn Org bereits einen Host hinterlegt hat,
        // nur Tests gegen genau diesen Host erlauben (verhindert, dass ein
        // User beliebige Hosts via Body-Param mit eigenen Creds anspricht).
        if (body.imap?.host && stored.email_imap_host && body.imap.host !== stored.email_imap_host) {
          return new Response(JSON.stringify({ error: `imap host pinned to ${stored.email_imap_host}` }), {
            status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        if (body.smtp?.host && stored.email_smtp_host && body.smtp.host !== stored.email_smtp_host) {
          return new Response(JSON.stringify({ error: `smtp host pinned to ${stored.email_smtp_host}` }), {
            status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
    }

    const imap = body.imap?.host ? await testImap(body.imap) : null;
    const smtp = body.smtp?.host ? await testSmtp(body.smtp) : null;

    // Persist results into user_connections
    if (m?.organization_id) {
      await admin.from("user_connections").upsert({
        user_id: u.user.id,
        organization_id: m.organization_id,
        last_test_at: new Date().toISOString(),
        last_test_imap_ok: imap?.ok ?? null,
        last_test_imap_message: imap?.message ?? null,
        last_test_smtp_ok: smtp?.ok ?? null,
        last_test_smtp_message: smtp?.message ?? null,
      }, { onConflict: "user_id,organization_id" });
    }

    return new Response(JSON.stringify({ imap, smtp }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return safeUpstreamError(e, "test-mail-connection", corsHeaders);
  }
});
