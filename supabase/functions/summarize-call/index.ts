// Summarize a transcribed call – uses shared aiProvider (mode-aware, cost log)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
import { callModuleAi } from "../_shared/aiProvider.ts";
import { requireServiceRole } from "../_shared/auth.ts";
import { SALES_PRINCIPLES_SHORT } from "../_shared/sales-knowledge.ts";
import { wrapUntrusted, PROMPT_INJECTION_SYSTEM_HINT } from "../_shared/prompt-safety.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

const SYSTEM = `Du analysierst Vertriebsanrufe für ein deutsches Inkasso-/Rechtsdienstleistungs-CRM.
Liefere prägnante, faktenbasierte Zusammenfassungen. Keine Bewertung von Persönlichkeit oder Emotion.

Berücksichtige beim Bewerten und beim Vorschlagen von next_actions die folgenden
Vertriebsprinzipien (insbesondere: nächster verbindlicher Schritt statt "ich melde mich",
Wert vor Preis, 4-Schritt-Einwandbehandlung):

${SALES_PRINCIPLES_SHORT}`;

const TOOL = {
  type: "function",
  function: {
    name: "save_call_analysis",
    description: "Strukturiertes Ergebnis der Call-Analyse",
    parameters: {
      type: "object",
      properties: {
        summary: { type: "string" },
        key_points: { type: "array", items: { type: "string" }, maxItems: 8 },
        next_actions: { type: "array", items: { type: "string" }, maxItems: 5 },
        tags: { type: "array", items: { type: "string" }, maxItems: 6 },
        sentiment: { type: "string", enum: ["positiv", "neutral", "negativ", "gemischt"] },
        crm_suggestions: {
          type: "object",
          properties: {
            next_step: { type: "string" },
            follow_up_in_days: { type: "number" },
            deal_temperature: { type: "string", enum: ["cold", "warm", "hot", "critical"] },
          },
          additionalProperties: false,
        },
      },
      required: ["summary", "key_points", "next_actions", "tags", "sentiment"],
      additionalProperties: false,
    },
  },
};

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") return preflight(corsHeaders);
  const unauth = requireServiceRole(req); if (unauth) return unauth;
  try {
    const { recording_id } = await req.json();
    if (!recording_id) return jerr("recording_id required", 400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: rec } = await supabase.from("call_recordings").select("*").eq("id", recording_id).single();
    if (!rec) return jerr("recording not found", 404);

    if (rec.consent_id) {
      const { data: consent } = await supabase.from("call_consents").select("analysis_allowed").eq("id", rec.consent_id).single();
      if (!consent?.analysis_allowed) return jerr("Analyse-Einwilligung fehlt", 403);
    } else {
      return jerr("Kein Consent verknüpft", 403);
    }

    const { data: tr } = await supabase.from("call_transcripts").select("full_text, language").eq("recording_id", recording_id).single();
    if (!tr?.full_text) return jerr("transcript missing", 400);

    const result = await callModuleAi({
      module: "summarize",
      organizationId: rec.organization_id,
      sessionId: recording_id,
      messages: [
        { role: "system", content: `${SYSTEM}\n\n${PROMPT_INJECTION_SYSTEM_HINT}` },
        { role: "user", content: `Transkript:\n\n${wrapUntrusted("transcript", tr.full_text)}\n\nErzeuge eine strukturierte Analyse.` },
      ],
      tools: [TOOL],
      toolChoice: { type: "function", function: { name: "save_call_analysis" } },
    });

    const aiJson = result.response as any;
    const toolCall = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall) return jerr("no analysis returned", 500);
    const args = JSON.parse(toolCall.function.arguments);

    await supabase.from("call_analyses").upsert({
      organization_id: rec.organization_id,
      recording_id,
      summary: args.summary,
      key_points: args.key_points ?? [],
      next_actions: args.next_actions ?? [],
      tags: args.tags ?? [],
      crm_suggestions: args.crm_suggestions ?? {},
      sentiment: args.sentiment ?? null,
      model_used: result.model,
    }, { onConflict: "recording_id" });

    await supabase.from("call_recordings").update({ status: "analyzed" }).eq("id", recording_id);

    return new Response(JSON.stringify({ ok: true, mode: result.mode, model: result.model }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return jerr(e instanceof Error ? e.message : "unknown", 500);
  }
});

function jerr(msg: string, status: number) {
  return new Response(JSON.stringify({ error: msg }), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
