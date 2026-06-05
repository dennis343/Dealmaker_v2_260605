// parse-script-text
// Nimmt einen rohen Skripttext (z.B. PDF-Copy, Word-Dokument, handgeschriebene Notiz)
// und schlägt eine strukturierte Sektionsliste für ein Live-Skript vor.
// Nutzt das Lovable AI Gateway mit Tool-Calling für deterministische JSON-Form.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
import { callModuleAi } from "../_shared/aiProvider.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

const SYSTEM = `Du bist ein erfahrener Sales-Coach und strukturierst Telefon-Skripte für ein deutsches Vertriebs-CRM.
Eingabe: ein roher Skripttext (z.B. aus Word, PDF, OneNote oder handschriftlich abgetippt).
Aufgabe: Schneide den Text in 3–8 wiederverwendbare Sektionen. Jede Sektion repräsentiert einen
nachvollziehbaren Schritt im Gespräch (z.B. "Eröffnung", "Bedarfsanalyse", "Einwandbehandlung",
"Abschlussfrage").

REGELN:
- Übernimm Wortlaut so weit wie möglich aus dem Original — formuliere NICHT neu, kürze nicht unnötig.
- Behalte direkte Anrede ("Sie" / "Du" wie im Original).
- Wenn du erkennbare Platzhalter-Stellen findest (z.B. "Vorname", "Anliegen", "Termin"),
  ersetze sie durch Merge-Felder im Format {{field_key}}, AUSSCHLIESSLICH wenn der field_key
  in der mitgelieferten Liste verfügbarer Felder vorkommt. Erfinde KEINE neuen field_keys.
- title: kurz (max 40 Zeichen), aktiv formuliert.
- goal: 1 Satz, was diese Sektion erreichen soll.
- trigger_keywords: 1–4 kurze Stichwörter, bei denen der Verkäufer in diese Sektion springen sollte
  (Kundenaussagen oder Reizwörter). Leer lassen, wenn nicht klar ableitbar.
- body: der eigentliche Sprechtext der Sektion, möglichst vollständig.
- Reihenfolge: chronologisch nach Gesprächsverlauf.
- Falls der Text wirr oder ohne erkennbare Struktur ist: lieber wenige, aber saubere Sektionen.`;

const TOOL = {
  type: "function",
  function: {
    name: "submit_script",
    description: "Strukturierte Sektionsliste für ein Live-Skript",
    parameters: {
      type: "object",
      properties: {
        sections: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              goal: { type: "string" },
              body: { type: "string" },
              trigger_keywords: { type: "array", items: { type: "string" } },
            },
            required: ["title", "body"],
          },
        },
        rationale: { type: "string", description: "Sehr kurze Begründung der Schnittentscheidung." },
      },
      required: ["sections"],
    },
  },
};

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") return preflight(corsHeaders);
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return jres({ ok: false, error: "missing auth" }, 401);

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userRes } = await userClient.auth.getUser();
    if (!userRes?.user) return jres({ ok: false, error: "unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const raw = String(body?.text ?? "").slice(0, 16000).trim();
    if (raw.length < 20) return jres({ ok: false, error: "Text zu kurz." }, 200);

    const fields = Array.isArray(body?.merge_fields) ? body.merge_fields : [];
    const fieldList = fields
      .filter((f: any) => f && typeof f.key === "string")
      .slice(0, 80)
      .map((f: any) => `- {{${f.key}}}${f.label ? ` (${String(f.label).slice(0, 60)})` : ""}`)
      .join("\n");

    // Resolve org for the user
    const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: membership } = await svc
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userRes.user.id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    const organizationId = (membership as { organization_id?: string } | null)?.organization_id;
    if (!organizationId) return jres({ ok: false, error: "Keine aktive Organisation" }, 200);

    let aiResult;
    try {
      aiResult = await callModuleAi({
        module: "script_coach",
        organizationId,
        userId: userRes.user.id,
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content:
              `Verfügbare Merge-Felder (NUR diese verwenden, sonst keine Platzhalter setzen):\n${fieldList || "(keine)"}\n\n` +
              `Skripttext:\n"""\n${raw}\n"""`,
          },
        ],
        tools: [TOOL],
        toolChoice: { type: "function", function: { name: "submit_script" } },
      });
    } catch (e) {
      console.error("parse-script-text ai error", e);
      return jres({ ok: false, error: e instanceof Error ? e.message : "AI Fehler" }, 200);
    }
    const aiJson = aiResult.response as any;
    const call = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!call) return jres({ ok: false, error: "Keine Sektionen erkannt." }, 200);

    let args: any = {};
    try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* noop */ }

    const knownKeys = new Set<string>(
      fields.filter((f: any) => f && typeof f.key === "string").map((f: any) => String(f.key)),
    );
    const sections = sanitizeSections(args.sections, knownKeys);
    if (sections.length === 0) return jres({ ok: false, error: "Keine Sektionen erkannt." }, 200);

    return jres({ ok: true, sections, rationale: typeof args.rationale === "string" ? args.rationale.slice(0, 400) : "" });
  } catch (e) {
    console.error("parse-script-text fatal", e);
    return jres({ ok: false, error: e instanceof Error ? e.message : "unknown" }, 500);
  }
});

function sanitizeSections(arr: any, knownKeys: Set<string>) {
  if (!Array.isArray(arr)) return [];
  const trim = (v: any, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  // Body: keep newlines, only trim trailing space and limit length.
  const trimBody = (v: any, max: number) =>
    typeof v === "string" ? v.replace(/[ \t]+\n/g, "\n").trim().slice(0, max) : "";
  // Strip {{field}} placeholders that the model invented.
  const cleanBody = (s: string) =>
    s.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, k) => (knownKeys.has(k) ? `{{${k}}}` : k));

  return arr
    .filter((s: any) => s && typeof s === "object")
    .map((s: any) => ({
      title: trim(s.title, 60) || "Sektion",
      goal: trim(s.goal, 200),
      body: cleanBody(trimBody(s.body, 4000)),
      trigger_keywords: Array.isArray(s.trigger_keywords)
        ? s.trigger_keywords.map((k: any) => trim(k, 40)).filter(Boolean).slice(0, 8)
        : [],
    }))
    .filter((s) => s.body.length > 0)
    .slice(0, 12);
}

function jres(body: any, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
