// script-coach-tip
// Liefert einen kurzen, dynamischen Coaching-Tipp zur aktuellen Skript-Sektion
// auf Basis des letzten Kunden-Sprechs. Wird vom CallScriptTeleprompter alle
// ~15 Sekunden aufgerufen und erscheint als Hinweis-Bubble im Teleprompter.
//
// EU AI Act: Wirkungseinschätzung, keine Diagnose. Knappe, handlungsorientierte
// Tipps („Pause machen", „Preis-Anker setzen"), keine Persönlichkeitsaussagen.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
import { callModuleAi } from "../_shared/aiProvider.ts";
import { SALES_PRINCIPLES_SHORT } from "../_shared/sales-knowledge.ts";
import { loadCoachDifficulty } from "../_shared/coach-difficulty.ts";

// N-2: CORS-Allowlist per request (siehe _shared/cors.ts)

const SYSTEM = `Du bist ein Live-Sales-Coach für Verkaufsgespräche (Inkasso/Schuldenregulierung, Deutsch).
Du beobachtest die letzten Sätze des Kunden und vergleichst sie mit der Skript-Sektion, die der Verkäufer gerade vorliest.

Deine Aufgabe: Liefere EINEN sehr kurzen, sofort umsetzbaren Tipp (max. 90 Zeichen), wie der Verkäufer JETZT reagieren sollte.

WICHTIG — EU AI Act / Wording:
- KEINE Diagnosen, KEINE objektive Emotionserkennung.
- Formuliere als Wirkungseinschätzung / Indikator / Tendenz.
- Erlaubt: "Pause machen", "Preis-Anker setzen", "Frage spiegeln", "Tonalität deutet auf Unsicherheit".
- Verboten: "Der Kunde ist wütend/glücklich/ängstlich".

Orientiere deine Tipps an diesen Vertriebsprinzipien:
${SALES_PRINCIPLES_SHORT}

Wenn nichts Relevantes zu sagen ist (Kunde sagt wenig, alles im grünen Bereich), gib kind="none" zurück.`;

const TOOL = {
  type: "function",
  function: {
    name: "submit_coach_tip",
    description: "Kurzer Live-Coaching-Tipp zur aktuellen Skript-Sektion",
    parameters: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: ["none", "info", "warning", "opportunity"],
          description: "none = kein relevanter Tipp; info = neutraler Hinweis; warning = Risiko adressieren; opportunity = Chance jetzt nutzen.",
        },
        tip: { type: "string", description: "Max. 90 Zeichen, Imperativ, deutsch." },
        reason: { type: "string", description: "1 Satz, max. 120 Zeichen, woran erkannt." },
      },
      required: ["kind"],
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

    const body = await req.json();
    const sectionTitle = String(body?.section_title ?? "").slice(0, 200);
    const sectionBody = String(body?.section_body ?? "").slice(0, 1500);
    const sectionGoal = String(body?.section_goal ?? "").slice(0, 300);
    const callType = String(body?.call_type ?? "setting").slice(0, 30);
    const customerWindow = String(body?.customer_window ?? "").slice(-1500);
    const recentTips: string[] = Array.isArray(body?.recent_tips) ? body.recent_tips.slice(-3) : [];
    const scriptId = typeof body?.script_id === "string" ? body.script_id : null;
    const sectionId = typeof body?.section_id === "string" ? body.section_id : null;
    const versionNo = typeof body?.version_no === "number" ? body.version_no : null;

    if (!customerWindow || customerWindow.length < 8) {
      return jres({ ok: true, kind: "none" });
    }

    // (Key + provider werden von callModuleAi resolved.)


    // Lerne aus historischem Feedback: hole je bis zu 5 als hilfreich/nicht hilfreich
    // bewertete Tipps für genau diese Sektion (oder Skript-Version) — als Few-Shot.
    let goodExamples: string[] = [];
    let badExamples: string[] = [];
    if (scriptId) {
      try {
        const svc = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        );
        let q = svc
          .from("call_script_coach_tip_events")
          .select("tip,feedback,section_id,version_no,feedback_at")
          .eq("script_id", scriptId)
          .not("feedback", "is", null)
          .not("tip", "is", null)
          .order("feedback_at", { ascending: false })
          .limit(40);
        const { data: rows } = await q;
        const list = (rows ?? []) as Array<{ tip: string | null; feedback: string | null; section_id: string | null; version_no: number | null }>;
        const prefer = (r: typeof list[number]) =>
          (sectionId && r.section_id === sectionId ? 0 : 1) +
          (versionNo != null && r.version_no === versionNo ? 0 : 1);
        const sorted = [...list].sort((a, b) => prefer(a) - prefer(b));
        for (const r of sorted) {
          const t = (r.tip ?? "").trim();
          if (!t) continue;
          if (r.feedback === "helpful" && goodExamples.length < 5 && !goodExamples.includes(t)) goodExamples.push(t);
          else if (r.feedback === "not_helpful" && badExamples.length < 5 && !badExamples.includes(t)) badExamples.push(t);
          if (goodExamples.length >= 5 && badExamples.length >= 5) break;
        }
      } catch (e) {
        console.warn("feedback fetch failed", e);
      }
    }

    const userText = `Call-Typ: ${callType}
Aktuelle Sektion: "${sectionTitle}"
Sektionsziel: ${sectionGoal || "—"}
Sektionstext, den der Verkäufer gerade vorliest:
"""
${sectionBody}
"""

Letzter Kunden-Sprech (Fenster):
"""
${customerWindow}
"""

${recentTips.length ? `Zuletzt gegebene Tipps (NICHT wiederholen):\n- ${recentTips.join("\n- ")}\n` : ""}${goodExamples.length ? `\nALS HILFREICH BEWERTETE Tipps in dieser Sektion (Stil/Form imitieren, NICHT wörtlich wiederholen):\n- ${goodExamples.join("\n- ")}\n` : ""}${badExamples.length ? `\nALS NICHT HILFREICH BEWERTETE Tipps (vermeide diese Formulierungen UND ähnliche Aussagen — sonst lieber kind="none"):\n- ${badExamples.join("\n- ")}\n` : ""}
Liefere EINEN Tipp via submit_coach_tip. Wenn nichts wirklich Sinnvolles zu sagen ist (oder nur etwas, das den "nicht hilfreich"-Beispielen ähnelt): kind="none".`;

    // Resolve org for the user
    const svcEarly = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: membership } = await svcEarly
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", userRes.user.id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    const organizationId = (membership as { organization_id?: string } | null)?.organization_id;
    if (!organizationId) return jres({ ok: false, error: "Keine aktive Organisation" }, 200);

    const difficulty = await loadCoachDifficulty(svcEarly, organizationId);
    const systemWithDifficulty = `${SYSTEM}\n\n${difficulty.instruction}`;

    let aiResult;
    try {
      aiResult = await callModuleAi({
        module: "script_coach",
        organizationId,
        userId: userRes.user.id,
        sessionId: scriptId,
        messages: [
          { role: "system", content: systemWithDifficulty },
          { role: "user", content: userText },
        ],
        tools: [TOOL],
        toolChoice: { type: "function", function: { name: "submit_coach_tip" } },
      });
    } catch (e) {
      console.error("script-coach-tip ai error", e);
      return jres({ ok: false, error: e instanceof Error ? e.message : "AI Fehler" }, 200);
    }
    const aiJson = aiResult.response as any;
    const call = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!call) return jres({ ok: true, kind: "none" });
    let args: any = {};
    try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* noop */ }

    const kind = ["none", "info", "warning", "opportunity"].includes(args.kind) ? args.kind : "none";
    return jres({
      ok: true,
      kind,
      tip: kind === "none" ? null : String(args.tip ?? "").slice(0, 140) || null,
      reason: args.reason ? String(args.reason).slice(0, 200) : null,
    });
  } catch (e) {
    console.error("script-coach-tip fatal", e);
    return jres({ ok: false, error: e instanceof Error ? e.message : "unknown" }, 500);
  }
});

function jres(body: any, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
