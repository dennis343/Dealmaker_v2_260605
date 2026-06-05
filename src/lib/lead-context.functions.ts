// Phase 4 H — Company-Context-Crawl
// Fetcht eine Webseiten-URL eines Leads, extrahiert relevanten Klartext
// (max. 3000 Zeichen) und cached das Ergebnis in deals.company_context.
// Der Kontext kann später in Sparring-Prompts gespielt werden
// ("KONTEXT DES KUNDEN-UNTERNEHMENS").
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MAX_BYTES = 1_500_000; // 1.5 MB Sicherheitslimit für die Antwort
const MAX_CONTEXT_CHARS = 3000;
const FETCH_TIMEOUT_MS = 12_000;

function stripHtmlToText(html: string): string {
  // Entferne <script>/<style>/<noscript>/<svg>-Blöcke
  let out = html.replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, " ");
  // Kommentare
  out = out.replace(/<!--[\s\S]*?-->/g, " ");
  // Block-Elemente → Zeilenumbruch für Lesbarkeit
  out = out.replace(/<\/(p|div|li|h[1-6]|section|article|header|footer|tr|br)>/gi, "\n");
  // Restliche Tags entfernen
  out = out.replace(/<[^>]+>/g, " ");
  // HTML-Entities (häufige)
  out = out
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  // Whitespace normalisieren
  out = out.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  return out;
}

const InputSchema = z.object({
  leadId: z.string().uuid(),
  url: z.string().url().max(500),
});

export const crawlLeadCompanyContext = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => InputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    // RLS-geschützter Lookup: der User muss Zugriff auf den Lead haben.
    const { data: lead, error: leadErr } = await supabase
      .from("deals")
      .select("id, organization_id")
      .eq("id", data.leadId)
      .maybeSingle();
    if (leadErr) throw new Error(leadErr.message);
    if (!lead) throw new Error("Lead nicht gefunden oder kein Zugriff");

    // SSRF-Härtung (M-3): zentralen Guard nutzen + jeden Redirect-Hop prüfen.
    const { assertSafeUrl, safeFetch } = await import("@/lib/ssrf-guard");
    let target: URL;
    try { target = new URL(data.url); } catch { throw new Error("Ungültige URL"); }
    try { assertSafeUrl(target); } catch (e) { throw new Error((e as Error).message); }

    // Webseite holen (mit Timeout)
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let html = "";
    try {
      const { response: res } = await safeFetch(target, {
        method: "GET",
        signal: controller.signal,
        maxRedirects: 5,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; LeadContextBot/1.0)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const ctype = res.headers.get("content-type") ?? "";
      if (!ctype.includes("text/") && !ctype.includes("xml") && !ctype.includes("html")) {
        throw new Error(`Nicht-Text-Antwort (${ctype || "unbekannt"})`);
      }
      const ab = await res.arrayBuffer();
      if (ab.byteLength > MAX_BYTES) throw new Error("Antwort zu groß (>1.5 MB)");
      html = new TextDecoder("utf-8", { fatal: false }).decode(ab);
    } catch (e) {
      const msg = (e as Error).name === "AbortError"
        ? "Zeitüberschreitung beim Abruf"
        : (e as Error).message;
      throw new Error(`Crawl fehlgeschlagen: ${msg}`);
    } finally {
      clearTimeout(timeout);
    }


    const text = stripHtmlToText(html);
    if (text.length < 50) throw new Error("Zu wenig Inhalt extrahiert");
    const context_text = text.slice(0, MAX_CONTEXT_CHARS);
    const fetchedAt = new Date().toISOString();

    const { error: upErr } = await supabase
      .from("deals")
      .update({
        company_context_url: target.toString(),
        company_context: context_text,
        company_context_fetched_at: fetchedAt,
      })
      .eq("id", data.leadId);
    if (upErr) throw new Error(upErr.message);

    return {
      url: target.toString(),
      context: context_text,
      chars: context_text.length,
      fetchedAt,
    };
  });
