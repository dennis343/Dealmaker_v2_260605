// Post-call analysis via Claude. Builds transcript + event list, asks Claude
// for summary / objection list / lead-score delta, stores into call_sessions.analysis.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireServiceRole } from "../_shared/auth.ts";
import { safeUpstreamError } from "../_shared/safe-error.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const unauth = requireServiceRole(req); if (unauth) return unauth;
  try {
    const { session_id } = await req.json();
    if (!session_id) return new Response(JSON.stringify({ error: "session_id required" }), { status: 400, headers: cors });

    const sb = createClient(SUPABASE_URL, SERVICE_ROLE);
    const { data: session } = await sb.from("call_sessions").select("*").eq("id", session_id).single();
    if (!session) return new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: cors });

    const { data: events } = await sb.from("call_events").select("*").eq("session_id", session_id).order("occurred_at");
    const transcript = (events ?? []).map((e: any) => `[${e.event_type}] ${e.transcript_segment ?? ""}`).join("\n");

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_KEY,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1500,
        system: "Du erstellst Post-Call-Reports für Vertriebsgespräche (Deutsch, Inkasso). Compliance: KEINE Diagnose, nur Wirkungseinschätzung. Antworte als reines JSON: {summary, key_objections:[{type,phrase}], buying_signals:[string], recommendations:[string], lead_score_delta:int (-20..20), emotional_curve:[{ts,label}], follow_up_tasks:[{title,description,priority<'low'|'medium'|'high'>,due_in_days:int(1..30),ai_reason}] (max 4, nur wenn konkreter Gesprächsbezug, sonst leer)}",
        messages: [{ role: "user", content: `Transkript-Events:\n${transcript || "(kein Transkript)"}` }],
      }),
    });
    if (!r.ok) {
      const t = await r.text();
      throw new Error(`anthropic ${r.status}: ${t}`);
    }
    const j = await r.json();
    const text = j.content?.[0]?.text ?? "{}";
    let analysis: any = {};
    try { analysis = JSON.parse(text.replace(/^```json\n?|\n?```$/g, "")); } catch { analysis = { summary: text }; }

    // Preserve any live-pipeline usage already stored, append Claude post-call usage.
    const existingUsage = (session.analysis as any)?.usage ?? {};
    analysis.usage = {
      ...existingUsage,
      claude: {
        input_tokens: j.usage?.input_tokens ?? 0,
        output_tokens: j.usage?.output_tokens ?? 0,
        model: "claude-sonnet-4-20250514",
      },
    };

    await sb.from("call_sessions").update({
      analysis,
      lead_score_delta: typeof analysis.lead_score_delta === "number" ? analysis.lead_score_delta : null,
      status: "analyzed",
    }).eq("id", session_id);

    // ── Auto-Tagging: write objections / signals / temperature back to the deal ──
    if (session.deal_id) {
      const objections = Array.isArray(analysis.key_objections) ? analysis.key_objections.slice(0, 8) : [];
      const signals    = Array.isArray(analysis.buying_signals)  ? analysis.buying_signals.slice(0, 8)  : [];
      const score      = typeof analysis.lead_score_delta === "number" ? analysis.lead_score_delta : 0;
      const temperature =
        score >= 12 ? "hot" :
        score >= 4  ? "warm" :
        score <= -8 ? "critical" :
        score <= -2 ? "cold" : "neutral";

      // Build flat tag list: objection-types, hot signal phrases, temperature
      const tags = Array.from(new Set([
        ...objections.map((o: any) => `einwand:${(o?.type ?? "other").toString().toLowerCase().slice(0, 32)}`),
        ...signals.slice(0, 4).map((s: any) => `signal:${String(s).toLowerCase().slice(0, 40)}`),
        `temperatur:${temperature}`,
      ].filter(Boolean))).slice(0, 16);

      // Merge with existing auto_tags (most recent 24)
      const { data: dealRow } = await sb.from("deals").select("auto_tags").eq("id", session.deal_id).single();
      const prev: string[] = Array.isArray(dealRow?.auto_tags) ? dealRow.auto_tags : [];
      const merged = Array.from(new Set([...tags, ...prev])).slice(0, 24);

      await sb.from("deals").update({
        auto_tags: merged,
        last_objections: objections,
        last_buying_signals: signals,
        deal_temperature: temperature,
        auto_tags_updated_at: new Date().toISOString(),
      }).eq("id", session.deal_id);
    }

    // Knowledge suggestions for new objection types
    if (Array.isArray(analysis.key_objections) && session.organization_id) {
      for (const o of analysis.key_objections) {
        if (o?.phrase) {
          await sb.from("knowledge_suggestions").insert({
            organization_id: session.organization_id,
            session_id,
            suggested_trigger: String(o.phrase).slice(0, 200),
            suggested_type: o.type ?? "other",
            status: "pending",
          }).select().maybeSingle();
        }
      }
    }

    // ── Auto-Tasks: Insert in tasks-Tabelle ──────────────────────────────────
    try {
      if (!session.auto_tasks_generated && session.user_id && session.deal_id) {
        // Config laden
        const { data: cfgRow } = await sb
          .from("settings")
          .select("value")
          .eq("organization_id", session.organization_id)
          .eq("key", "call_intelligence_config")
          .maybeSingle();
        const cfg = (cfgRow?.value ?? {}) as any;
        const autoTasksEnabled = cfg.auto_tasks_enabled !== false;
        const minDurationMin = Number(cfg.min_duration_min ?? 3);
        const maxTasks = Math.min(Number(cfg.max_tasks ?? 4), 8);
        const durationSec = session.duration_sec ?? 0;

        if (autoTasksEnabled && durationSec >= minDurationMin * 60) {
          const tasks = Array.isArray(analysis.follow_up_tasks)
            ? analysis.follow_up_tasks.slice(0, maxTasks)
            : [];
          if (tasks.length > 0) {
            const rows = tasks
              .filter((t: any) => t && typeof t.title === "string" && t.title.trim().length > 2)
              .map((t: any) => {
                const days = Math.max(1, Math.min(30, Number(t.due_in_days ?? 3)));
                const priority = ["low", "medium", "high"].includes(t.priority) ? t.priority : "medium";
                return {
                  organization_id: session.organization_id,
                  case_id: session.deal_id,
                  contact_id: session.contact_id ?? null,
                  assigned_to: session.user_id,
                  created_by: session.user_id,
                  call_session_id: session.id,
                  title: String(t.title).slice(0, 200),
                  description: t.description ? String(t.description).slice(0, 1000) : null,
                  ai_reason: t.ai_reason ? String(t.ai_reason).slice(0, 500) : null,
                  auto_generated: true,
                  priority,
                  type: "follow_up",
                  status: "open",
                  due_at: new Date(Date.now() + days * 86400 * 1000).toISOString(),
                };
              });
            if (rows.length > 0) {
              await sb.from("tasks").insert(rows);
            }
          }
          await sb.from("call_sessions").update({ auto_tasks_generated: true }).eq("id", session_id);
        }
      }
    } catch (taskErr) {
      console.error("auto-tasks generation failed", taskErr);
    }

    return new Response(JSON.stringify({ ok: true, analysis }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return safeUpstreamError(e, "finalize-call-session", cors);
  }
});
