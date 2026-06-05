// script-suggest-from-calls
// Schlägt Skript-Sektionen aus den letzten gewonnenen Top-Calls der Organisation
// vor (Setting / Closing / Discovery / Custom). Nutzt Lovable AI Gateway mit
// Tool-Calling für strukturierte Ausgabe und respektiert RLS via User-Client.
//
// EU AI Act: Vorschlag, keine Persönlichkeits- oder Emotionsanalyse.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

const SYSTEM = `Du bist ein erfahrener Sales-Trainer für Inkasso-/Schuldenregulierungs-Verkauf (Deutsch).
Du analysierst Transkripte mehrerer GEWONNENER Telefonate und destillierst daraus ein wiederverwendbares Live-Skript.

Output-Regeln:
- 4–7 klar abgegrenzte Sektionen in logischer Reihenfolge.
- Jede Sektion: kurzer prägnanter Titel, Zielsatz (was soll erreicht werden), Sektionstext im Sprecher-Du, max. 4 kurze Sätze.
- Verwende Merge-Felder in doppelten geschweiften Klammern wo sinnvoll (z.B. {{first_name}}, {{occasion}}, {{debt_amount}}, {{debt_country}}).
- trigger_keywords: 2–6 typische Kunden-Phrasen, die anzeigen, dass diese Sektion gerade gebraucht wird (kleingeschrieben, deutsch).
- KEINE Persönlichkeitsdiagnosen. Keine reißerischen Versprechen. Kein "garantiert".
- Sprache: Sie-Form, klar, höflich, verbindlich.`;

const TOOL = {
  type: "function",
  function: {
    name: "submit_script_draft",
    description: "Strukturierter Skript-Entwurf, abgeleitet aus Top-Call-Transkripten",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Vorgeschlagener Skript-Name, max. 60 Zeichen." },
        rationale: {
          type: "string",
          description: "1-2 Sätze, woran in den Top-Calls die Sektionen erkennbar waren.",
        },
        sections: {
          type: "array",
          minItems: 4,
          maxItems: 7,
          items: {
            type: "object",
            properties: {
              title: { type: "string", description: "Kurzer Sektionstitel, max. 40 Zeichen." },
              goal: { type: "string", description: "Sektionsziel, ein Satz." },
              body: { type: "string", description: "Vorzulesender Text, max. 4 Sätze, Sie-Form, mit Merge-Tags wo sinnvoll." },
              trigger_keywords: {
                type: "array",
                items: { type: "string" },
                description: "Kunden-Phrasen, die zu dieser Sektion springen lassen (kleingeschrieben).",
              },
            },
            required: ["title", "goal", "body", "trigger_keywords"],
          },
        },
      },
      required: ["name", "sections"],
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
    const callType = ["setting", "closing", "discovery", "custom"].includes(body?.call_type)
      ? body.call_type
      : "setting";
    const maxCalls = Math.max(2, Math.min(10, Number(body?.max_calls ?? 6)));

    // 1) Aktive Org für den User holen
    const { data: mem } = await userClient
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userRes.user.id)
      .eq("status", "active")
      .maybeSingle();
    const orgId = (mem as any)?.organization_id;
    if (!orgId) return jres({ ok: false, error: "no_active_organization" }, 400);

    // 2) Letzte gewonnene Deals
    const { data: wonDeals, error: dealErr } = await userClient
      .from("deals")
      .select("id")
      .eq("organization_id", orgId)
      .not("won_at", "is", null)
      .order("won_at", { ascending: false })
      .limit(20);
    if (dealErr) return jres({ ok: false, error: dealErr.message }, 200);
    const dealIds = (wonDeals ?? []).map((d: any) => d.id);
    if (dealIds.length === 0) {
      return jres({ ok: false, error: "Noch keine gewonnenen Deals — Generator braucht erfolgreiche Calls als Vorlage." }, 200);
    }

    // 3) Recordings dieser Deals + Transkripte (RLS filtert eigene/team/admin-sichtbare)
    const { data: recs } = await userClient
      .from("call_recordings")
      .select("id, started_at, duration_seconds")
      .in("case_id", dealIds)
      .eq("status", "transcribed")
      .order("started_at", { ascending: false })
      .limit(maxCalls * 2);
    const recIds = (recs ?? []).map((r: any) => r.id);
    if (recIds.length === 0) {
      // Fallback: auch 'analyzed' & beliebigen Status erlauben
      const { data: recs2 } = await userClient
        .from("call_recordings")
        .select("id, started_at")
        .in("case_id", dealIds)
        .order("started_at", { ascending: false })
        .limit(maxCalls * 2);
      (recs2 ?? []).forEach((r: any) => recIds.push(r.id));
    }
    if (recIds.length === 0) {
      return jres({ ok: false, error: "Keine zugänglichen Aufzeichnungen für die letzten Top-Calls gefunden." }, 200);
    }

    const { data: transcripts } = await userClient
      .from("call_transcripts")
      .select("recording_id, full_text")
      .in("recording_id", recIds.slice(0, maxCalls * 2));
    const texts = (transcripts ?? [])
      .map((t: any) => (t.full_text ?? "").trim())
      .filter((s: string) => s.length > 200)
      .slice(0, maxCalls);
    if (texts.length === 0) {
      return jres({ ok: false, error: "Transkripte zu kurz oder nicht verfügbar." }, 200);
    }

    // Längen begrenzen, damit Prompt nicht explodiert
    const compact = texts.map((t, i) => `### CALL ${i + 1}\n${t.slice(0, 6000)}`).join("\n\n");

    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) return jres({ ok: false, error: "AI Gateway nicht konfiguriert" }, 200);

    const userText = `Erstelle ein ${callType.toUpperCase()}-Skript (Inkasso/Schuldenregulierung, B2C, Deutsch),
abgeleitet aus den folgenden ${texts.length} GEWONNENEN Calls. Identifiziere wiederkehrende Phasen,
nimm die Formulierungen, die in mehreren Calls erfolgreich waren, und destilliere sie zu
4–7 wiederverwendbaren Sektionen.

${compact}

Liefere das Ergebnis ausschließlich via Tool submit_script_draft.`;

    const aiResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-pro",
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: userText },
        ],
        tools: [TOOL],
        tool_choice: { type: "function", function: { name: "submit_script_draft" } },
      }),
    });
    if (aiResp.status === 429) return jres({ ok: false, error: "Rate-Limit erreicht — bitte gleich nochmal versuchen." }, 200);
    if (aiResp.status === 402) return jres({ ok: false, error: "KI-Guthaben aufgebraucht. Bitte Workspace-Credits aufladen." }, 200);
    if (!aiResp.ok) {
      const t = await aiResp.text();
      console.error("AI error", aiResp.status, t);
      return jres({ ok: false, error: `AI Fehler ${aiResp.status}` }, 200);
    }
    const aiJson = await aiResp.json();
    const call = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!call) return jres({ ok: false, error: "Keine Sektionen generiert." }, 200);
    let args: any = {};
    try { args = JSON.parse(call.function.arguments || "{}"); }
    catch { return jres({ ok: false, error: "Ungültige KI-Antwort." }, 200); }

    const sections = Array.isArray(args.sections) ? args.sections : [];
    const cleaned = sections.slice(0, 7).map((s: any) => ({
      id: crypto.randomUUID(),
      title: String(s.title ?? "").slice(0, 60) || "Sektion",
      goal: s.goal ? String(s.goal).slice(0, 200) : "",
      body: String(s.body ?? "").slice(0, 1500),
      trigger_keywords: Array.isArray(s.trigger_keywords)
        ? s.trigger_keywords.map((k: any) => String(k).toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 8)
        : [],
    }));

    return jres({
      ok: true,
      name: String(args.name ?? "KI-Vorschlag").slice(0, 80),
      rationale: args.rationale ? String(args.rationale).slice(0, 500) : null,
      script_type: callType,
      sections: cleaned,
      source_call_count: texts.length,
    });
  } catch (e) {
    console.error("script-suggest-from-calls fatal", e);
    return jres({ ok: false, error: e instanceof Error ? e.message : "unknown" }, 500);
  }
});

function jres(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
