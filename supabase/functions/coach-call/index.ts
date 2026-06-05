// Coaching analysis – uses shared aiProvider (mode-aware, key hierarchy, cost log)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
import { callModuleAi } from "../_shared/aiProvider.ts";
import { requireServiceRole } from "../_shared/auth.ts";
import { SALES_PRINCIPLES } from "../_shared/sales-knowledge.ts";
import { loadCoachDifficulty } from "../_shared/coach-difficulty.ts";
import { wrapUntrusted, PROMPT_INJECTION_SYSTEM_HINT } from "../_shared/prompt-safety.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

const SYSTEM = `Du bist ein erfahrener Sales-Coach für Vertriebsanrufe (Inkasso/Schuldenregulierung, Deutsch).
Bewerte den Anruf objektiv anhand des Transkripts. Sei konkret, zitiere kurz aus dem Gespräch.
Scores 0-100. Fokus: Discovery (Bedarfsanalyse), Einwandbehandlung, Abschluss-Technik.
Identifiziere jeden Kundeneinwand und bewerte die Reaktion des Agents.

Nutze beim Bewerten ausdrücklich die folgenden Vertriebsprinzipien als Maßstab —
besonders harte Abschlusslogik, Wertverankerung vor Preis, 4-Schritt-Einwandbehandlung
und die roten Flaggen:

${SALES_PRINCIPLES}`;

const TOOL = {
  type: "function",
  function: {
    name: "submit_coaching",
    description: "Strukturiertes Coaching-Feedback für den Anruf",
    parameters: {
      type: "object",
      properties: {
        overall_score: { type: "integer", minimum: 0, maximum: 100 },
        discovery_score: { type: "integer", minimum: 0, maximum: 100 },
        objection_handling_score: { type: "integer", minimum: 0, maximum: 100 },
        closing_score: { type: "integer", minimum: 0, maximum: 100 },
        strengths: { type: "array", items: { type: "string" }, maxItems: 5 },
        weaknesses: { type: "array", items: { type: "string" }, maxItems: 5 },
        coaching_tips: {
          type: "array", maxItems: 6,
          items: {
            type: "object",
            properties: {
              area: { type: "string", enum: ["discovery", "objection", "closing", "rapport", "process"] },
              tip: { type: "string" },
              example: { type: "string" },
            },
            required: ["area", "tip"],
          },
        },
        objections: {
          type: "array", maxItems: 8,
          items: {
            type: "object",
            properties: {
              quote: { type: "string" },
              type: { type: "string" },
              agent_response: { type: "string" },
              handled_well: { type: "boolean" },
              better_response: { type: "string" },
            },
            required: ["quote", "type", "handled_well"],
          },
        },
      },
      required: ["overall_score", "discovery_score", "objection_handling_score", "closing_score", "strengths", "weaknesses", "coaching_tips", "objections"],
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

    const { data: rec } = await supabase
      .from("call_recordings").select("id, organization_id, consent_id").eq("id", recording_id).single();
    if (!rec) return jerr("recording not found", 404);

    if (rec.consent_id) {
      const { data: c } = await supabase.from("call_consents").select("analysis_allowed").eq("id", rec.consent_id).single();
      if (!c?.analysis_allowed) return jerr("Analyse nicht erlaubt (Consent fehlt)", 403);
    }

    const { data: tr } = await supabase
      .from("call_transcripts").select("full_text").eq("recording_id", recording_id).maybeSingle();
    if (!tr?.full_text) return jerr("kein Transkript vorhanden", 400);

    const difficulty = await loadCoachDifficulty(supabase, rec.organization_id);
    const systemWithDifficulty = `${SYSTEM}\n\n${difficulty.instruction}\n\n${PROMPT_INJECTION_SYSTEM_HINT}`;

    const result = await callModuleAi({
      module: "post_call_coach",
      organizationId: rec.organization_id,
      sessionId: recording_id,
      messages: [
        { role: "system", content: systemWithDifficulty },
        { role: "user", content: `Transkript:\n\n${wrapUntrusted("transcript", tr.full_text)}\n\nBitte rufe das Tool submit_coaching mit deinem strukturierten Feedback auf.` },
      ],
      tools: [TOOL],
      toolChoice: { type: "function", function: { name: "submit_coaching" } },
    });

    const aiJson = result.response as any;
    const call = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!call) return jerr("Kein Tool-Call zurückgegeben", 500);
    const args = JSON.parse(call.function.arguments || "{}");

    await supabase.from("call_coaching").upsert({
      organization_id: rec.organization_id,
      recording_id,
      overall_score: args.overall_score,
      discovery_score: args.discovery_score,
      objection_handling_score: args.objection_handling_score,
      closing_score: args.closing_score,
      strengths: args.strengths ?? [],
      weaknesses: args.weaknesses ?? [],
      coaching_tips: args.coaching_tips ?? [],
      objections: args.objections ?? [],
      model_used: result.model,
    }, { onConflict: "recording_id" });

    return new Response(JSON.stringify({ ok: true, overall_score: args.overall_score, mode: result.mode, model: result.model }), {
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
