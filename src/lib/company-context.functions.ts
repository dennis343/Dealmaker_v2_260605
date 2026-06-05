// Phase 4-H: Company-Context-Crawl
// Holt eine URL serverseitig, strippt HTML/Scripts, extrahiert Klartext
// und gibt einen gekürzten Kontext (≤3000 Zeichen) zurück.
// Kein externer Dienst nötig — pure Worker-Fetch + Regex-Strip.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({
  url: z.string().url().max(500),
});

const MAX_BYTES = 600_000; // ~600KB Quell-HTML
const MAX_CHARS = 3000;

function stripHtml(html: string): string {
  // Skripte/Styles/Noscript/SVG entfernen
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  // Titel + Meta-Description bevorzugt vorne anstellen
  const titleMatch = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaMatch = s.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    || s.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);

  // Alle Tags raus → Whitespace normalisieren
  s = s.replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

  const prefix: string[] = [];
  if (titleMatch?.[1]) prefix.push(`TITEL: ${titleMatch[1].replace(/<[^>]+>/g, " ").trim()}`);
  if (metaMatch?.[1]) prefix.push(`BESCHREIBUNG: ${metaMatch[1].trim()}`);

  const combined = (prefix.length ? prefix.join("\n") + "\n\n" : "") + s;
  return combined.slice(0, MAX_CHARS);
}

// SSRF-Guards: blockt localhost, private IP-Ranges und Cloud-Metadata-Endpoints.
// Wir prüfen sowohl die Eingangs-URL als auch jede Redirect-Stufe (manuelles Follow).
function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, ""); // IPv6 Klammern weg

  // Hostnamen-Patterns
  if (
    h === "localhost" ||
    h === "ip6-localhost" ||
    h === "ip6-loopback" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".lan")
  ) {
    return true;
  }

  // IPv4
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [parseInt(v4[1], 10), parseInt(v4[2], 10)];
    if (a === 0 || a === 10 || a === 127) return true;            // 0.x, 10.x, loopback
    if (a === 169 && b === 254) return true;                       // link-local + AWS metadata
    if (a === 172 && b >= 16 && b <= 31) return true;             // 172.16.0.0/12
    if (a === 192 && b === 168) return true;                       // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true;            // CGNAT 100.64/10
    if (a >= 224) return true;                                     // Multicast/Reserved
    return false;
  }

  // IPv6 (vereinfacht)
  if (h.includes(":")) {
    if (h === "::1" || h === "::") return true;
    if (h.startsWith("fc") || h.startsWith("fd")) return true;    // ULA fc00::/7
    if (h.startsWith("fe80")) return true;                        // link-local
    if (h.startsWith("ff")) return true;                          // multicast
    return true; // IPv6-Adresse als Hostname → grundsätzlich blockieren (zu schwer sicher zu parsen)
  }

  return false;
}

function assertSafeUrl(u: URL): void {
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Nur http(s)-URLs erlaubt");
  }
  if (isBlockedHost(u.hostname)) {
    throw new Error("Interne/private Hosts sind nicht erlaubt");
  }
}

async function safeFetch(initialUrl: URL, signal: AbortSignal): Promise<{ res: Response; finalUrl: URL }> {
  let current = initialUrl;
  // Bis zu 5 manuelle Redirects, jede Stufe sicherheitsgeprüft
  for (let i = 0; i < 6; i++) {
    assertSafeUrl(current);
    const res = await fetch(current.toString(), {
      method: "GET",
      redirect: "manual",
      signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SparringContextBot/1.0)",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "de,en;q=0.7",
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return { res, finalUrl: current };
      current = new URL(loc, current);
      continue;
    }
    return { res, finalUrl: current };
  }
  throw new Error("Zu viele Weiterleitungen");
}

export const crawlCompanyContext = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => schema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const startedAt = Date.now();

    // Org-Kontext für Audit-Log ermitteln (best-effort, blockiert nichts).
    let orgId: string | null = null;
    try {
      const { data: m } = await supabase
        .from("organization_members")
        .select("organization_id")
        .eq("user_id", userId)
        .eq("status", "active")
        .maybeSingle();
      orgId = m?.organization_id ?? null;
    } catch {
      /* ignore */
    }

    async function writeLog(entry: {
      ok: boolean;
      final_url: string | null;
      status_code: number | null;
      error: string | null;
      context_chars: number | null;
    }) {
      if (!orgId) return;
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("company_context_crawl_logs" as any).insert({
          organization_id: orgId,
          user_id: userId,
          requested_url: data.url,
          final_url: entry.final_url,
          ok: entry.ok,
          status_code: entry.status_code,
          error: entry.error,
          context_chars: entry.context_chars,
          duration_ms: Date.now() - startedAt,
        } as any);
      } catch (e) {
        console.warn("crawl audit log failed", e);
      }
    }

    let url: URL;
    try {
      url = new URL(data.url);
      assertSafeUrl(url);
    } catch (e: any) {
      await writeLog({ ok: false, final_url: null, status_code: null, error: e?.message ?? "invalid url", context_chars: null });
      throw e;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    let res: Response;
    let finalUrl: URL;
    try {
      const r = await safeFetch(url, controller.signal);
      res = r.res;
      finalUrl = r.finalUrl;
    } catch (e: any) {
      const msg = `Website nicht erreichbar: ${e?.message ?? "timeout"}`;
      await writeLog({ ok: false, final_url: url.toString(), status_code: null, error: msg, context_chars: null });
      throw new Error(msg);
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const msg = `Website-Antwort ${res.status}`;
      await writeLog({ ok: false, final_url: finalUrl.toString(), status_code: res.status, error: msg, context_chars: null });
      throw new Error(msg);
    }
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("html") && !ct.includes("text")) {
      const msg = `Unpassender Content-Type: ${ct || "unbekannt"}`;
      await writeLog({ ok: false, final_url: finalUrl.toString(), status_code: res.status, error: msg, context_chars: null });
      throw new Error(msg);
    }

    const buf = await res.arrayBuffer();
    const sliced = buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf;
    const html = new TextDecoder("utf-8", { fatal: false }).decode(sliced);

    const context_text = stripHtml(html);
    if (context_text.length < 40) {
      const msg = "Konnte keinen Klartext extrahieren";
      await writeLog({ ok: false, final_url: finalUrl.toString(), status_code: res.status, error: msg, context_chars: context_text.length });
      throw new Error(msg);
    }

    await writeLog({ ok: true, final_url: finalUrl.toString(), status_code: res.status, error: null, context_chars: context_text.length });

    return {
      url: finalUrl.toString(),
      context: context_text,
      length: context_text.length,
      fetchedAt: new Date().toISOString(),
    };
  });


