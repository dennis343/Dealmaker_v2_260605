// analyze-screen-frame – uses shared aiProvider (mode-aware screen_analysis module)
// Datenschutz: Screenshot wird NICHT persistiert.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { callModuleAi } from "../_shared/aiProvider.ts";
import { requireUserId, assertOrgMember } from "../_shared/org-auth.ts";
import { wrapUntrusted, PROMPT_INJECTION_SYSTEM_HINT } from "../_shared/prompt-safety.ts";
import { safeUpstreamError } from "../_shared/safe-error.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ALLOWED_CONTENT_TYPES = new Set([
  "pricing_table", "document", "presentation", "competitor",
  "debt_overview", "process_chart", "email", "other", "nothing_relevant",
]);

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const SYSTEM = `Du analysierst einen Screenshot vom Bildschirm eines Vertriebsberaters einer Inkasso-/Schuldenregulierungs-Kanzlei während eines Kundengespräches.

Antworte AUSSCHLIESSLICH mit validem JSON in genau diesem Schema (kein Text davor oder danach):
{
  "content_type": "pricing_table" | "document" | "presentation" | "competitor" | "debt_overview" | "process_chart" | "email" | "other" | "nothing_relevant",
  "content_summary": "Was ist auf dem Bildschirm zu sehen? Max. 1 Satz, keine personenbezogenen Daten.",
  "coaching_hint": "Was sollte der Berater jetzt wissen/tun? Max. 12 Wörter. null wenn nichts Relevantes.",
  "urgency": "low" | "medium" | "high"
}

Antworte mit content_type "nothing_relevant" wenn:
- Der Bildschirm leer, unscharf oder gesperrt ist
- Kein verkaufsrelevanter Inhalt sichtbar ist
- Nur allgemeine Desktop-/Browser-Chrome zu sehen ist

Vertraulichkeit: Gib KEINE Namen, Adressen, IBANs, Telefonnummern oder andere personenbezogene Daten aus dem Bild wieder. Beschreibe nur den Inhaltstyp.

${PROMPT_INJECTION_SYSTEM_HINT}`;

interface Body {
  sessionKey: string;
  base64Image: string;
  organizationId?: string;
  callContext?: Record<string, unknown>;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const body = (await req.json()) as Body;
    if (!body?.sessionKey || !body?.base64Image) {
      return json({ error: "sessionKey and base64Image required" }, 400);
    }

    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

    // SECURITY (K-3): authenticate the caller and bind organizationId to its
    // membership. Previously the function trusted verify_jwt alone, never
    // called auth.getUser(), and accepted any organizationId from the body —
    // which let any logged-in user broadcast screen hints on any tenant's
    // realtime channel and charge AI costs to the victim org.
    let userId: string;
    try {
      userId = await requireUserId(req);
    } catch (resp) {
      if (resp instanceof Response) return resp;
      throw resp;
    }

    // Resolve organizationId: from body, or look up via live session sessionKey -> snapshots.
    let organizationId = body.organizationId ?? null;
    if (!organizationId) {
      const { data: snap } = await supabase
        .from("live_call_intelligence_snapshots")
        .select("organization_id")
        .eq("session_key", body.sessionKey)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      organizationId = (snap as { organization_id?: string } | null)?.organization_id ?? null;
    }
    if (!organizationId) return json({ error: "organization context missing" }, 400);

    try {
      await assertOrgMember(supabase, userId, organizationId);
    } catch (resp) {
      if (resp instanceof Response) return resp;
      throw resp;
    }

    const ctxSummary = body.callContext
      ? wrapUntrusted("user_text", `Gesprächskontext: ${JSON.stringify(body.callContext).slice(0, 600)}`)
      : "Gesprächskontext: unbekannt";

    let aiResult;
    try {
      aiResult = await callModuleAi({
        module: "screen_analysis",
        organizationId,
        sessionId: body.sessionKey,
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: [
              { type: "text", text: ctxSummary },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${body.base64Image}` } },
            ],
          },
        ],
      });
    } catch (e) {
      console.error("[analyze-screen-frame] aiProvider error", e);
      return json({ error: "ai_gateway_error" }, 500);
    }

    const data = aiResult.response as any;
    const raw = data?.choices?.[0]?.message?.content ?? "";
    const cleaned = String(raw).replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
    let result: any = {};
    try {
      result = JSON.parse(cleaned);
    } catch {
      const m = cleaned.match(/\{[\s\S]*\}/);
      if (m) {
        try { result = JSON.parse(m[0]); } catch { result = {}; }
      }
    }

    const rawType = String(result.content_type ?? "nothing_relevant");
    const contentType = ALLOWED_CONTENT_TYPES.has(rawType) ? rawType : "nothing_relevant";
    const summary = result.content_summary ? String(result.content_summary).slice(0, 240) : null;
    const hint = result.coaching_hint ? String(result.coaching_hint).slice(0, 200) : null;
    const urgency = ["low", "medium", "high"].includes(result.urgency) ? result.urgency : "low";

    const payload = {
      content_type: contentType,
      content_summary: summary,
      coaching_hint: hint,
      urgency,
      at: new Date().toISOString(),
    };

    if (contentType !== "nothing_relevant" && hint) {
      try {
        const ch = supabase.channel(`call:${body.sessionKey}`);
        await ch.send({ type: "broadcast", event: "screen_hint", payload });
        await supabase.removeChannel(ch);
      } catch (e) {
        console.warn("[analyze-screen-frame] broadcast failed", e);
      }
    }

    return json({ ok: true, ...payload, mode: aiResult.mode, model: aiResult.model });
  } catch (e: any) {
    return safeUpstreamError(e, "analyze-screen-frame", corsHeaders);
  }
});

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
