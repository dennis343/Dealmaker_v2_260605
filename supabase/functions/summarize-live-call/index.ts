// summarize-live-call
//
// At the end of a Live Call Intelligence session, aggregates all snapshots +
// transcript stored under a session_key, asks Lovable AI Gateway (Gemini 2.5
// Flash, tool calling) for a structured call summary and persists it as:
//   - one note on the linked lead (notes table) so the existing notes/tasks
//     workflow surfaces it,
//   - up to 5 follow-up tasks (tasks table) covering the AI-proposed
//     next-best actions.
//
// The summary covers: synopsis, detected closing resistance / emotion
// indicators (framed as "Wirkungseinschätzung"), next best action and
// concrete follow-up steps. Compliance wording matches the live panel.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { callModuleAi } from "../_shared/aiProvider.ts";
import { assertOrgMember } from "../_shared/org-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SYSTEM = `Du fasst ein abgeschlossenes Verkaufsgespräch (Inkasso/Schuldenregulierung, Deutsch) zusammen.

WICHTIG — EU AI Act / Wording:
- KEINE psychologischen Diagnosen, KEINE objektive Emotionserkennung.
- Formuliere als Wirkungseinschätzung / Indikator / Tendenz.
- Erlaubt: "wirkte abwehrend", "Stressindikatoren stiegen", "Tonalität deutete auf Unsicherheit hin".
- Verboten: "Der Kunde war wütend/glücklich/ängstlich", absolute Persönlichkeitsaussagen.

Du erhältst:
- Aggregierte KPI-Reihen (Closing-/Termin-Wahrscheinlichkeit, Widerstand, Stress, Dominanz),
- chronologische Live-Empfehlungen,
- ein gekürztes Transkript (agent: / customer:).

Erzeuge eine knappe, faktenbasierte Bilanz und 1–5 konkrete Folgeaufgaben (Imperativ, je max. 80 Zeichen).`;

const TOOL = {
  type: "function",
  function: {
    name: "submit_call_summary",
    description: "Strukturierte Zusammenfassung eines beendeten Gesprächs",
    parameters: {
      type: "object",
      properties: {
        synopsis: { type: "string", description: "2–4 Sätze, sachliche Bilanz." },
        next_best_action: { type: "string", description: "1 Satz, max. 140 Zeichen, Imperativ." },
        closing_resistance: {
          type: "object",
          properties: {
            level: { type: "string", enum: ["niedrig", "moderat", "hoch", "kritisch"] },
            cues: { type: "array", items: { type: "string" }, maxItems: 5, description: "Beobachtete Signale (Wirkungseinschätzung, keine Diagnose)." },
          },
          required: ["level", "cues"],
        },
        emotion_indicators: {
          type: "array",
          maxItems: 5,
          items: { type: "string" },
          description: "Tendenz-Signale wie 'Stressindikatoren stiegen bei Preisthema', NICHT 'Kunde war gestresst'.",
        },
        key_points: { type: "array", items: { type: "string" }, maxItems: 8 },
        objections: { type: "array", items: { type: "string" }, maxItems: 5 },
        buying_signals: { type: "array", items: { type: "string" }, maxItems: 5 },
        sentiment: { type: "string", enum: ["positiv", "neutral", "negativ", "gemischt"] },
        follow_up_tasks: {
          type: "array",
          maxItems: 5,
          items: {
            type: "object",
            properties: {
              title: { type: "string", description: "Imperativ, max. 80 Zeichen." },
              description: { type: "string", description: "1–2 Sätze Kontext, optional." },
              due_in_days: { type: "integer", minimum: 0, maximum: 60 },
              priority: { type: "string", enum: ["low", "medium", "high", "critical"] },
            },
            required: ["title"],
          },
        },
        follow_up_appointments: {
          type: "array",
          maxItems: 5,
          description: "Im Gespräch konkret vereinbarte oder vorgeschlagene Folgetermine (Rückruf, Beratungstermin, Meeting). Nur eintragen, wenn ein Termin tatsächlich Thema war.",
          items: {
            type: "object",
            properties: {
              title: { type: "string", description: "Kurzer Titel, max. 80 Zeichen, z. B. 'Rückruf zur Ratenvereinbarung'." },
              description: { type: "string", description: "Was soll im Termin besprochen werden, max. 240 Zeichen." },
              suggested_at_iso: { type: "string", description: "Vorgeschlagener Termin als ISO-8601 (z. B. 2026-05-13T10:00:00). Nur setzen, wenn konkret im Gespräch genannt." },
              suggested_when_text: { type: "string", description: "Frei formulierter Zeitpunkt, falls kein exaktes Datum genannt wurde (z. B. 'nächste Woche Dienstag vormittags')." },
            },
            required: ["title"],
          },
        },
      },
      required: ["synopsis", "next_best_action", "closing_resistance", "emotion_indicators", "key_points", "follow_up_tasks", "sentiment"],
    },
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const body = await req.json();
    const { organization_id, session_key, case_id = null, contact_id = null, duration_seconds = 0, call_activity_id = null } = body ?? {};
    if (!organization_id || !session_key) return jerr("organization_id and session_key required", 400);

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return jerr("missing auth", 401);
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userRes } = await userClient.auth.getUser();
    const user = userRes?.user;
    if (!user) return jerr("unauthorized", 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // SECURITY (K-5): caller must be active member of the org before we
    // service-role insert notes/tasks under client-supplied case_id /
    // contact_id. Cross-org case_id / contact_id are additionally rejected
    // below so an attacker cannot inject notes into a foreign deal even
    // within the same org if the IDs don't belong to it.
    try {
      await assertOrgMember(admin, user.id, organization_id);
    } catch (resp) {
      if (resp instanceof Response) return resp;
      throw resp;
    }
    if (case_id) {
      const { data: caseRow } = await admin
        .from("deals").select("organization_id, contact_id")
        .eq("id", case_id).maybeSingle();
      if (!caseRow || caseRow.organization_id !== organization_id) {
        return jerr("case_id does not belong to organization", 403);
      }
      if (contact_id && caseRow.contact_id && caseRow.contact_id !== contact_id) {
        return jerr("contact_id does not match case", 403);
      }
    } else if (contact_id) {
      const { data: cRow } = await admin
        .from("contacts").select("organization_id")
        .eq("id", contact_id).maybeSingle();
      if (!cRow || cRow.organization_id !== organization_id) {
        return jerr("contact_id does not belong to organization", 403);
      }
    }

    // Pull all snapshots for this session.
    const { data: snaps } = await admin
      .from("live_call_intelligence_snapshots")
      .select("*")
      .eq("organization_id", organization_id)
      .eq("session_key", session_key)
      .order("ts_seconds", { ascending: true })
      .limit(200);

    const snapshots = (snaps ?? []) as any[];
    if (snapshots.length === 0) {
      return jres({ ok: false, error: "Keine Snapshots — nichts zu fassen." }, 200);
    }

    const transcript = snapshots
      .map((s) => s.transcript_delta)
      .filter((t) => typeof t === "string" && t.trim().length > 0)
      .join("\n")
      .slice(-12_000);

    const avg = (k: string) => {
      const xs = snapshots.map((s) => s[k]).filter((v: unknown) => typeof v === "number");
      return xs.length ? Math.round(xs.reduce((a: number, b: number) => a + b, 0) / xs.length) : null;
    };
    // Outcome-KPIs (Termin/Abschluss/Stimmung am Ende) sollen das ENDERGEBNIS abbilden,
    // nicht den Durchschnitt über das ganze Gespräch. Wir nehmen den Mittelwert der letzten
    // ~25% Snapshots (mind. 3, max 10) — so wird ein am Ende fest vereinbarter Termin nicht
    // durch niedrige Werte aus der Eröffnungsphase verwässert.
    const tailCount = Math.min(10, Math.max(3, Math.ceil(snapshots.length * 0.25)));
    const tail = snapshots.slice(-tailCount);
    const finalVal = (k: string) => {
      const xs = tail.map((s) => s[k]).filter((v: unknown) => typeof v === "number");
      return xs.length ? Math.round(xs.reduce((a: number, b: number) => a + b, 0) / xs.length) : null;
    };
    const maxVal = (k: string) => {
      const xs = snapshots.map((s) => s[k]).filter((v: unknown) => typeof v === "number") as number[];
      return xs.length ? Math.max(...xs) : null;
    };
    const kpiAverages = {
      conversation_quality_score: avg("conversation_quality_score"),
      closing_probability: finalVal("closing_probability"),
      appointment_probability: finalVal("appointment_probability"),
      resistance_level: finalVal("resistance_level"),
      stress_indicator_level: avg("stress_indicator_level"),
      positive_signal_level: avg("positive_signal_level"),
      seller_dominance: avg("seller_dominance"),
      customer_openness: avg("customer_openness"),
    };
    const kpiPeaks = {
      closing_probability_peak: maxVal("closing_probability"),
      appointment_probability_peak: maxVal("appointment_probability"),
    };

    const timeline = snapshots
      .map((s) => `${fmtTs(s.ts_seconds)}  ${s.recommended_action ?? s.current_risk ?? s.explanation ?? "—"}`)
      .slice(-40)
      .join("\n");

    const userText = `Dauer: ${fmtTs(duration_seconds)} (${snapshots.length} Snapshots)

KPI am Ende des Gesprächs (Mittelwert der letzten ${tailCount} Snapshots): ${JSON.stringify(kpiAverages)}
KPI-Spitzen im Verlauf: ${JSON.stringify(kpiPeaks)}

WICHTIG: Wenn im Transkript ein konkreter Termin/Folgegespräch verbindlich vereinbart wurde,
muss "sentiment" mindestens "gemischt" oder "positiv" sein und die "closing_resistance.level"
darf NICHT "kritisch" sein. Trage den Termin in "follow_up_appointments" ein.

Live-Empfehlungen (Timeline):
${timeline}

Transkript (gekürzt):
"""
${transcript || "(leer)"}
"""

Erstelle die Zusammenfassung via Tool-Call submit_call_summary.`;

    let aiResult;
    try {
      aiResult = await callModuleAi({
        module: "summarize",
        organizationId: organization_id,
        userId: user.id,
        sessionId: session_key,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: userText },
        ],
        tools: [TOOL],
        toolChoice: { type: "function", function: { name: "submit_call_summary" } },
      });
    } catch (e) {
      console.error("summarize-live-call ai error", e);
      return jres({ ok: false, error: e instanceof Error ? e.message : "AI Fehler" }, 200);
    }
    const aiJson = aiResult.response as any;
    const call = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!call) return jres({ ok: false, error: "Keine strukturierte Antwort." }, 200);
    let args: any = {};
    try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* noop */ }

    const noteText = renderNote({ args, kpiAverages, durationSeconds: duration_seconds, snapshotCount: snapshots.length });

    const appointments = Array.isArray(args.follow_up_appointments)
      ? args.follow_up_appointments.slice(0, 5).map((a: any) => ({
          title: String(a?.title ?? "").slice(0, 120),
          description: a?.description ? String(a.description).slice(0, 500) : null,
          suggested_at_iso: typeof a?.suggested_at_iso === "string" ? a.suggested_at_iso : null,
          suggested_when_text: a?.suggested_when_text ? String(a.suggested_when_text).slice(0, 200) : null,
        })).filter((a: any) => a.title)
      : [];

    let noteId: string | null = null;
    if (case_id) {
      const { data: ins, error: noteErr } = await admin.from("notes").insert({
        organization_id,
        case_id,
        contact_id,
        note_text: noteText,
        user_id: user.id,
        visibility: "normal",
        metadata: {
          kind: "call_summary",
          session_key,
          follow_up_appointments: appointments,
          summary: args,
          kpi_averages: kpiAverages,
          snapshot_count: snapshots.length,
          sentiment: args.sentiment ?? null,
          duration_seconds,
        },
      }).select("id").single();
      if (noteErr) console.error("note insert", noteErr);
      noteId = ins?.id ?? null;
    }

    // Update existing call_activities row (created when the user pressed the
    // Call button) with the AI summary, duration, and a reached/sentiment hint.
    if (call_activity_id) {
      const startedAt = new Date(Date.now() - (duration_seconds ?? 0) * 1000).toISOString();
      const endedAt = new Date().toISOString();
      const summary = String(args.synopsis ?? "").slice(0, 4000);
      const update: Record<string, unknown> = {
        ended_at: endedAt,
        duration_seconds: duration_seconds || null,
        note: noteText.slice(0, 8000),
        result_label: args.sentiment ? `KI-Auswertung · ${args.sentiment}` : "KI-Auswertung",
      };
      // Wenn die KI „Termin" als Folgeaktion vorschlägt, markieren wir
      // appointment_scheduled NICHT automatisch — dafür reicht der manuelle Dialog.
      // Aber „erreicht" lässt sich heuristisch ableiten: Snapshots existieren = Gespräch fand statt.
      update.was_reached = snapshots.length > 2 ? true : null;
      const { error: updErr } = await admin
        .from("call_activities")
        .update(update)
        .eq("id", call_activity_id);
      if (updErr) console.error("call_activities update", updErr);
      void startedAt; void summary;
    }

    let tasksCreated = 0;
    if (case_id && Array.isArray(args.follow_up_tasks)) {
      const rows = args.follow_up_tasks.slice(0, 5).map((t: any) => {
        const dueDays = typeof t.due_in_days === "number" ? Math.max(0, Math.min(60, t.due_in_days)) : 1;
        const due = new Date(Date.now() + dueDays * 86_400_000).toISOString();
        return {
          organization_id,
          case_id,
          contact_id,
          title: String(t.title ?? "").slice(0, 120) || "Folgeaufgabe nach Anruf",
          description: t.description ? String(t.description).slice(0, 1000) : null,
          due_at: due,
          priority: ["low", "medium", "high", "critical"].includes(t.priority) ? t.priority : "medium",
          assigned_to: user.id,
          created_by: user.id,
          status: "open",
        };
      });
      if (rows.length > 0) {
        const { error: taskErr, count } = await admin.from("tasks").insert(rows, { count: "exact" });
        if (taskErr) console.error("tasks insert", taskErr);
        else tasksCreated = count ?? rows.length;
      }
    }

    return jres({ ok: true, note_id: noteId, tasks_created: tasksCreated, summary: args }, 200);
  } catch (e) {
    console.error("summarize-live-call fatal", e);
    return jerr(e instanceof Error ? e.message : "unknown", 500);
  }
});

function fmtTs(s: number) {
  const m = Math.floor((s ?? 0) / 60);
  const r = (s ?? 0) % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function renderNote(p: { args: any; kpiAverages: Record<string, number | null>; durationSeconds: number; snapshotCount: number }): string {
  const a = p.args ?? {};
  const lines: string[] = [];
  lines.push(`📞 Anruf-Zusammenfassung (KI) — ${new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}`);
  lines.push(`Dauer: ${fmtTs(p.durationSeconds)}`);
  lines.push("");
  if (a.synopsis) { lines.push("Bilanz:"); lines.push(a.synopsis); lines.push(""); }
  if (a.next_best_action) { lines.push(`Nächste beste Aktion: ${a.next_best_action}`); lines.push(""); }
  if (a.closing_resistance) {
    lines.push(`Closing-Widerstand: ${a.closing_resistance.level ?? "—"}`);
    if (Array.isArray(a.closing_resistance.cues) && a.closing_resistance.cues.length > 0) {
      a.closing_resistance.cues.forEach((c: string) => lines.push(`  • ${c}`));
    }
    lines.push("");
  }
  if (Array.isArray(a.emotion_indicators) && a.emotion_indicators.length > 0) {
    lines.push("Wirkungs-/Emotionsindikatoren (keine Diagnose):");
    a.emotion_indicators.forEach((c: string) => lines.push(`  • ${c}`));
    lines.push("");
  }
  if (Array.isArray(a.key_points) && a.key_points.length > 0) {
    lines.push("Kernpunkte:");
    a.key_points.forEach((c: string) => lines.push(`  • ${c}`));
    lines.push("");
  }
  if (Array.isArray(a.objections) && a.objections.length > 0) {
    lines.push("Einwände:");
    a.objections.forEach((c: string) => lines.push(`  • ${c}`));
    lines.push("");
  }
  if (Array.isArray(a.buying_signals) && a.buying_signals.length > 0) {
    lines.push("Kaufsignale:");
    a.buying_signals.forEach((c: string) => lines.push(`  • ${c}`));
    lines.push("");
  }
  if (Array.isArray(a.follow_up_tasks) && a.follow_up_tasks.length > 0) {
    lines.push("Vorgeschlagene Folgeaufgaben:");
    a.follow_up_tasks.forEach((t: any) => lines.push(`  ☐ ${t.title}${t.due_in_days != null ? ` (in ${t.due_in_days} Tagen)` : ""}`));
    lines.push("");
  }
  if (Array.isArray(a.follow_up_appointments) && a.follow_up_appointments.length > 0) {
    lines.push("Vorgeschlagene Folgetermine:");
    a.follow_up_appointments.forEach((t: any) => {
      const when = t.suggested_at_iso
        ? new Date(t.suggested_at_iso).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })
        : (t.suggested_when_text || "Termin offen");
      lines.push(`  📅 ${t.title} — ${when}`);
      if (t.description) lines.push(`     ${t.description}`);
    });
    lines.push("");
  }
  lines.push(`Stimmung im Gespräch: ${a.sentiment ?? "—"}`);
  lines.push("");
  const kpi = p.kpiAverages ?? {};
  const kpiLines = humanKpiLines(kpi);
  if (kpiLines.length > 0) {
    lines.push("Wirkungs-Kennzahlen (Mittelwerte 0–100, KI-Einschätzung):");
    kpiLines.forEach((l) => lines.push(`  • ${l}`));
    lines.push("");
  }
  
  return lines.join("\n");
}

function humanKpiLines(k: Record<string, number | null>): string[] {
  const labels: Record<string, string> = {
    conversation_quality_score: "Gesprächsqualität",
    closing_probability: "Abschluss-Wahrscheinlichkeit (Stand am Ende)",
    appointment_probability: "Termin-Wahrscheinlichkeit (Stand am Ende)",
    resistance_level: "Widerstand des Kunden (Stand am Ende)",
    stress_indicator_level: "Stress-Indikator (Ø)",
    positive_signal_level: "Positive Signale (Ø)",
    seller_dominance: "Redeanteil Verkäufer",
    customer_openness: "Offenheit des Kunden",
  };
  const out: string[] = [];
  for (const [key, label] of Object.entries(labels)) {
    const v = k[key];
    if (typeof v !== "number") continue;
    out.push(`${label}: ${v}/100 (${kpiBucket(v)})`);
  }
  return out;
}
function kpiBucket(v: number): string {
  if (v >= 75) return "sehr hoch";
  if (v >= 55) return "hoch";
  if (v >= 35) return "mittel";
  if (v >= 15) return "niedrig";
  return "sehr niedrig";
}

function jres(body: any, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function jerr(msg: string, status: number) {
  return new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
