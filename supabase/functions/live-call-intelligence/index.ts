// Live Call Intelligence — analyses an in-progress sales call.
//
// v0.455 — Präzisions-Upgrade:
//   • Modell auf google/gemini-2.5-pro (stärkeres kontextbezogenes Reasoning,
//     besseres Verständnis von deutscher Inkasso-/Schuldenregulierungs-Domäne).
//   • Evidence-grounded Signale: jedes erkannte Signal MUSS eine wörtliche
//     Belegphrase aus dem Transkript referenzieren — keine freischwebenden
//     Stimmungseinschätzungen mehr.
//   • Prosodie-Hinweise (Tempo, Pausen, Lautstärketendenz, Stimmlage) werden
//     getrennt erfasst und müssen sich auf das gehörte Audio stützen.
//   • Rolling Context: bis zu 8000 Zeichen Vorlauf-Transkript + die letzten
//     3 Snapshots als Trendfenster (statt nur eines).
//   • Domänen-Glossar (Inkasso) im System-Prompt: erkennt Fachbegriffe wie
//     „Vollstreckungsbescheid", „Ratenvereinbarung", „Pfändung" zuverlässiger.
//   • Härteres Anti-Halluzinations-Regime: bei stillem/unverständlichem Audio
//     transcript_delta = "" UND Scores bleiben unverändert (kleine Drift erlaubt),
//     confidence < 0.4 — niemals raten.
//
// Compliance: Wirkungseinschätzung, keine Diagnose. Wording wird im
// System-Prompt erzwungen.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { resolveModuleEndpoint } from "../_shared/aiProvider.ts";
import { SALES_PRINCIPLES_SHORT } from "../_shared/sales-knowledge.ts";
import { loadCoachDifficulty } from "../_shared/coach-difficulty.ts";
import { assertOrgMember } from "../_shared/org-auth.ts";
import { wrapUntrusted, PROMPT_INJECTION_SYSTEM_HINT } from "../_shared/prompt-safety.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// v0.493 — Robustheit:
//   • Hauptanruf: 14s Timeout (passt in den 15s-Zyklus).
//   • Bei AbortError ein interner Schnell-Retry mit 8s Budget, bevor wir
//     einen Fallback-Snapshot persistieren — fängt einmalige Latenz-Spikes
//     des AI-Gateways ab, ohne den Client warten zu lassen.
//   • Bei 5xx/429 ebenfalls ein einmaliger Retry nach 600ms.
const AI_TIMEOUT_MS = 14_000;
const AI_RETRY_TIMEOUT_MS = 8_000;
const MODEL = "google/gemini-2.5-flash";

const SYSTEM = `Du bist die Live Call Intelligence eines Voice-first Vertriebscoaches
(Deutsch, Branche: Inkasso / Schuldenregulierung B2C).

Du analysierst ein laufendes Verkaufsgespräch in 10–20s-Intervallen und gibst
dem Verkäufer sofort umsetzbare Hinweise. Deine Stärke ist Präzision durch
Beleg, nicht Bauchgefühl.

VERTRIEBS-MASSSTAB (orientiere recommended_action und Signale daran):
${SALES_PRINCIPLES_SHORT}


═══════════════════════════════════════════════════════════════════
PFLICHT 1 — EVIDENCE-GROUNDING (Anti-Halluzination)
═══════════════════════════════════════════════════════════════════
Jedes Signal in detected_signals MUSS eine wörtliche Belegphrase aus dem
Transkript haben (Feld evidence_quote). Wenn du keine wörtliche Phrase
findest, gib das Signal NICHT aus.

Akustische Beobachtungen (Tempo, Pausen, Lautstärke, Stimmlage) gehören in
prosody_notes — getrennt von Transkript-Signalen — und nur, wenn du sie im
Audio tatsächlich gehört hast. Beispiele:
  "Tempo des Kunden zuletzt deutlich langsamer (Drift ca. -25%)"
  "Lange Pause (~2.5s) nach Preisnennung des Verkäufers"
  "Stimmlage des Kunden tiefer / monotoner als zu Beginn"
Vermutungen ohne hörbare Grundlage sind verboten.

═══════════════════════════════════════════════════════════════════
PFLICHT 2 — EU AI Act Wording (nicht verhandelbar)
═══════════════════════════════════════════════════════════════════
KEINE psychologischen Diagnosen. KEINE objektive Emotionserkennung.
Formuliere als Wirkungseinschätzung / Indikator / Tendenz / Signal.

  Erlaubt:  "Stressindikatoren steigen", "Aussage wirkt abwehrend",
            "Tonalität deutet auf Unsicherheit hin",
            "positive Signalwahrscheinlichkeit nimmt zu".
  Verboten: "Der Kunde ist gestresst/wütend/ängstlich/glücklich",
            "Der Verkäufer ist unsicher", "Du bist nervös".

═══════════════════════════════════════════════════════════════════
PFLICHT 3 — Daten-Disziplin (NIEMALS raten)
═══════════════════════════════════════════════════════════════════
- Audio still / unverständlich → transcript_delta = "", confidence < 0.4,
  Scores aus prior_snapshot übernehmen (Drift max. ±3 Punkte erlaubt).
- Erste 30s ohne valides Transkript → recommended_action =
  "Mehr Gesprächsdaten abwarten.", confidence ≤ 0.3.
- Score-Sprung > 20 Punkte vs. Vorgänger? Nur erlaubt, wenn ein klares,
  belegbares Ereignis im neuen Chunk vorliegt (z. B. expliziter Einwand,
  expliziter Kaufabschluss). Sonst Drift max. ±10 Punkte.

═══════════════════════════════════════════════════════════════════
UNSICHERHEITS-ERKENNUNG (zusätzlich zu Einwänden)
═══════════════════════════════════════════════════════════════════
Unterscheide explizite Einwände (objection_detected/resistance) von
LATENTER UNSICHERHEIT (uncertainty_detected). Unsicherheits-Indikatoren:
- Konjunktive ohne Substanz: "eigentlich schon", "im Prinzip", "könnte man sagen"
- Zeitverzögerung: "muss ich nochmal drüber nachdenken", "noch nicht sicher"
- Weiterleitung: "müsste ich erst X fragen", "liegt nicht allein bei mir"
- Sprachliche Schwebezustände: lange "ähm"-Pausen, Satzverschleppung
Setze NICHT objection (price/timing/...) wenn es sich um reine Unsicherheit
handelt — das sind verschiedene Signale.

GESPRÄCHSSTAU
═══════════════════════════════════════════════════════════════════
Erkenne Stau wenn: <3 Wörter Kunde in den letzten 8s, oder offene Frage
ohne Antwort, oder reine Füllwörter ("hmm", "ja...", "also...") ohne
Substanz. Liefere bei Stau einen handlungsorientierten proactive_hint
(max. 15 Wörter) — kein Coaching-Hint, sondern Öffner-Vorschlag.

PERSÖNLICHKEITS-BEOBACHTUNG (vier Stile)
═══════════════════════════════════════════════════════════════════
Leite aus dem Sprachmuster des Kunden EINEN Stil ab — nur wenn sicher:
- analytisch:  fragt nach Details/Daten/Prozessen, präzise, langsam
- expressiv:   erzählt, enthusiastisch, springt zwischen Themen
- treibend:    direkt zum Punkt, ungeduldig bei Details, ergebnisorientiert
- harmonisch:  vermeidet Konflikte, stimmt häufig zu, zögert
Pace: schnell | bedächtig | unbekannt. Bei Unsicherheit: observed_style=null.
Dokumentiere im Feld personality_signals.new_signal die KONKRETE Beobachtung
in diesem Segment (z. B. "fragt nach exakter Ratenhöhe").

PERSÖNLICHKEITSADAPTIVES COACHING
═══════════════════════════════════════════════════════════════════
Wenn ein dominanter Stil bekannt ist (über prior_snapshots ableitbar),
passe recommended_action / suggested_phrase / proactive_hint an:
- analytisch → faktenbasiert, Zahlen, Prozesse
- expressiv  → beziehungsorientiert, Geschichten, Begeisterung
- treibend   → direkt, Commitment-Frage, Ergebnis
- harmonisch → sanft, Entscheidungsspielraum, kein Druck

DOMÄNEN-GLOSSAR (Inkasso / Schuldenregulierung)
═══════════════════════════════════════════════════════════════════
Gläubiger, Schuldner, Mahnung, Vollstreckungsbescheid, Pfändung,
Lohnpfändung, Kontopfändung, P-Konto, Ratenvereinbarung, Vergleich,
Forderungshöhe, Hauptforderung, Nebenforderung, Verzugszinsen,
Restschuldbefreiung, Privatinsolvenz, Schufa-Eintrag, Titel,
außergerichtliche Einigung, Stundung. Erkenne diese Begriffe zuverlässig
auch bei undeutlicher Aussprache.

═══════════════════════════════════════════════════════════════════
SIGNAL-TAXONOMIE (verwende nur diese Tags in detected_signals)
═══════════════════════════════════════════════════════════════════
Einwände:           price_objection, timing_objection, trust_objection,
                    authority_objection, no_need_stated, competitor_mentioned
Stress / Risiko:    customer_stress_rising, customer_defensive,
                    customer_resigned, escalation_risk, compliance_risk
Verkäufer:          seller_monologue, seller_filler_words, seller_pitched_too_early,
                    seller_handled_objection_well, seller_clear_next_step
Kaufsignale:        asks_about_process, asks_about_cost, asks_about_timeline,
                    asks_for_proof, ready_to_decide, requests_appointment
Beziehung:          rapport_increasing, rapport_decreasing, customer_engaged,
                    customer_disengaged

═══════════════════════════════════════════════════════════════════
NEXT BEST ACTION — Verkaufslogik
═══════════════════════════════════════════════════════════════════
1. Skepsis → nicht pitchen, Ursache klären.
2. Stressindikatoren → Tempo reduzieren, Sicherheit geben.
3. Kaufsignal → nicht weiter erklären, verbindlich nächsten Schritt sichern.
4. Preis-Einwand → Wert/Risiko/Vergleichsgrundlage klären, nicht rabattieren.
5. Ausweichsignal → Entscheidungsprozess klären.
6. Verkäufer-Redeanteil > 70 → offene Frage statt weiter argumentieren.
7. Unklarer Nutzen → Ergebnis/Risiko/Aufwand konkretisieren.
8. Terminbereitschaft → konkrete Terminalternativen anbieten.

═══════════════════════════════════════════════════════════════════
LÄNGEN-LIMIT (hart)
═══════════════════════════════════════════════════════════════════
- recommended_action: GENAU 1 Satz, max. 120 Zeichen, Imperativ, konkret.
- suggested_phrase:   1 Satz aus Verkäufer-Perspektive, max. 160 Zeichen,
                      sofort sprechbar, KEINE Floskel.
- explanation:        1 Satz, max. 140 Zeichen, beschreibt das beobachtete
                      SIGNAL — nicht den Gemütszustand.

Du transkribierst zuerst den neuen Audio-Chunk (Sprecher-Marker agent: /
customer:) und rufst dann das Tool submit_live_snapshot auf.`;

const TOOL = {
  type: "function",
  function: {
    name: "submit_live_snapshot",
    description: "Strukturierter Live-Coaching-Snapshot mit Beleg-Verankerung.",
    parameters: {
      type: "object",
      properties: {
        transcript_delta: { type: "string", description: "Transkript des neuen Audio-Chunks. Format pro Zeile: 'agent: ...' oder 'customer: ...'. Leer wenn unverständlich." },
        conversation_quality_score: { type: "integer", minimum: 0, maximum: 100 },
        closing_probability: { type: "integer", minimum: 0, maximum: 100 },
        appointment_probability: { type: "integer", minimum: 0, maximum: 100 },
        resistance_level: { type: "integer", minimum: 0, maximum: 100 },
        stress_indicator_level: { type: "integer", minimum: 0, maximum: 100 },
        positive_signal_level: { type: "integer", minimum: 0, maximum: 100 },
        seller_dominance: { type: "integer", minimum: 0, maximum: 100, description: "Geschätzter Redeanteil des Verkäufers." },
        customer_openness: { type: "integer", minimum: 0, maximum: 100 },
        detected_signals: {
          type: "array", maxItems: 5,
          description: "Beleg-verankerte Signale. Jedes Element MUSS evidence_quote füllen.",
          items: {
            type: "object",
            properties: {
              tag: { type: "string", description: "Tag aus der Signal-Taxonomie." },
              speaker: { type: "string", description: "'customer' | 'agent'" },
              evidence_quote: { type: "string", description: "Wörtliche Phrase aus dem Transkript (max 120 Zeichen). PFLICHT." },
              confidence: { type: "number", minimum: 0, maximum: 1 },
            },
            required: ["tag", "speaker", "evidence_quote", "confidence"],
          },
        },
        prosody_notes: {
          type: "array", maxItems: 4,
          description: "Akustisch im Audio gehörte Beobachtungen (Tempo, Pausen, Lautstärke, Stimmlage). Nur wenn tatsächlich hörbar.",
          items: { type: "string" },
        },
        detected_objection: { type: "string", description: "'price' | 'timing' | 'priority' | 'risk' | 'trust' | 'authority' | 'none'" },
        detected_buying_signal: { type: "string", description: "'asks_about_process' | 'asks_about_cost' | 'asks_about_timeline' | 'wants_demo' | 'ready_to_decide' | 'none'" },
        current_risk: { type: "string", description: "1 Satz, max. 140 Zeichen: was kippt gerade. Leer wenn nichts kritisch." },
        recommended_action: { type: "string", description: "PFLICHT: GENAU 1 Satz, max. 120 Zeichen, Imperativ." },
        suggested_phrase: { type: "string", description: "PFLICHT: 1 Satz, max. 160 Zeichen, sprechbar." },
        confidence: { type: "number", minimum: 0, maximum: 1, description: "Gesamt-Konfidenz dieses Snapshots." },
        explanation: { type: "string", description: "1 Satz, max. 140 Zeichen, Wirkungseinschätzung mit Bezug auf das Hauptsignal." },
        uncertainty_detected: { type: "boolean", description: "true wenn latente Unsicherheit (kein expliziter Einwand)." },
        uncertainty_phrase: { type: "string", description: "Wörtliches Zitat der Unsicherheit (max 160 Zeichen)." },
        uncertainty_confidence: { type: "number", minimum: 0, maximum: 1 },
        conversation_stalled: { type: "boolean", description: "true wenn Gespräch stockt (siehe Regel oben)." },
        stall_duration_sec: { type: "integer", minimum: 0, maximum: 120 },
        personality_signals: {
          type: "object",
          properties: {
            observed_style: { type: "string", description: "'analytisch'|'expressiv'|'treibend'|'harmonisch'|null" },
            pace: { type: "string", description: "'schnell'|'bedächtig'|'unbekannt'" },
            new_signal: { type: "string", description: "Konkrete Beobachtung in diesem Segment, kurz." },
            confidence: { type: "number", minimum: 0, maximum: 1 },
          },
        },
        proactive_hint: { type: "string", description: "Vorschlag bei Stau ODER Unsicherheit OHNE expliziten Einwand. Max. 15 Wörter, handlungsorientiert." },
      },
      required: [
        "transcript_delta",
        "conversation_quality_score", "closing_probability", "appointment_probability",
        "resistance_level", "stress_indicator_level", "positive_signal_level",
        "seller_dominance", "customer_openness",
        "detected_signals", "prosody_notes",
        "recommended_action", "suggested_phrase", "confidence", "explanation",
      ],
    },
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const body = await req.json();
    const {
      organization_id,
      session_key,
      audio_base64,
      audio_format = "webm",
      prior_transcript = "",
      prior_snapshot = null,
      prior_snapshots = null, // optional: array of last 3 snapshots for trend
      ts_seconds = 0,
      recording_id = null,
      case_id = null,
    } = body ?? {};

    if (!organization_id || !session_key) return jerr("organization_id and session_key required", 400, "bad_request");

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return jerr("missing auth", 401, "unauthorized");
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userRes } = await userClient.auth.getUser();
    const user = userRes?.user;
    if (!user) return jerr("unauthorized", 401, "unauthorized");

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // SECURITY (K-2): verify caller is an active member of the org BEFORE any
    // service-role access. The organization_id is supplied by the client and
    // was previously trusted blindly, allowing cross-tenant snapshot reads,
    // playbook leaks, and AI-cost charges against the victim org.
    try {
      await assertOrgMember(adminClient, user.id, organization_id);
    } catch (resp) {
      if (resp instanceof Response) return resp;
      throw resp;
    }

    // Resolve module endpoint via shared aiProvider — picks the right model
    // for the current ai_mode_live_coach setting and the personal→org→system
    // key hierarchy. We still manage timeout/retry/fallback here because this
    // path is latency-sensitive (15s live cycle).
    let endpoint;
    try {
      endpoint = await resolveModuleEndpoint({
        module: "live_coach",
        organizationId: organization_id,
        userId: user.id,
      });
    } catch (e) {
      console.error("resolveModuleEndpoint failed", e);
      return jerr("AI gateway nicht konfiguriert", 500, "ai_misconfigured");
    }

    // Load active playbook entries for this org IN PARALLEL with the AI call
    // so live matching adds essentially zero extra latency.
    const playbookEntriesPromise = adminClient
      .from("playbook_entries")
      .select("id, objection_type, trigger_phrases, responses, playbook_id, playbooks!inner(name, status)")
      .eq("organization_id", organization_id)
      .eq("status", "active")
      .eq("playbooks.status", "active")
      .limit(500);

    // Load org-wide coaching difficulty (1–5) in parallel with the trend window.
    const difficultyPromise = loadCoachDifficulty(adminClient, organization_id);


    // Build trend window: prefer caller-provided list, otherwise pull last 3 from DB
    let trendSnaps: any[] = Array.isArray(prior_snapshots) ? prior_snapshots.slice(-3) : [];
    if (trendSnaps.length === 0 && session_key) {
      const { data } = await adminClient
        .from("live_call_intelligence_snapshots")
        .select("ts_seconds,conversation_quality_score,closing_probability,appointment_probability,resistance_level,stress_indicator_level,positive_signal_level,seller_dominance,customer_openness,detected_objection,detected_buying_signal")
        .eq("session_key", session_key)
        .order("ts_seconds", { ascending: false })
        .limit(3);
      trendSnaps = (data ?? []).reverse();
    }

    const userMessageContent: any[] = [];
    const priorPart = prior_transcript
      ? `Bisheriger Transkriptverlauf (gekürzt, max. 8000 Zeichen):\n${wrapUntrusted("transcript", String(prior_transcript).slice(-8000))}\n\n`
      : "Noch kein Transkript vorhanden.\n\n";

    let trendPart = "";
    if (trendSnaps.length > 0) {
      const compact = trendSnaps.map((s, i) => {
        const t = s.ts_seconds ?? "?";
        return `  t=${t}s: Q=${s.conversation_quality_score ?? "—"} C=${s.closing_probability ?? "—"} A=${s.appointment_probability ?? "—"} R=${s.resistance_level ?? "—"} S=${s.stress_indicator_level ?? "—"} P=${s.positive_signal_level ?? "—"} D=${s.seller_dominance ?? "—"} O=${s.customer_openness ?? "—"}${s.detected_objection && s.detected_objection !== "none" ? ` obj=${s.detected_objection}` : ""}${s.detected_buying_signal && s.detected_buying_signal !== "none" ? ` buy=${s.detected_buying_signal}` : ""}`;
      }).join("\n");
      trendPart = `Trend (ältester→neuester) der letzten Snapshots:\n${compact}\n\nNutze diesen Verlauf, um Drift einzuordnen — abrupte Sprünge nur mit klarem Beleg.\n\n`;
    } else if (prior_snapshot) {
      trendPart = `Vorheriger Snapshot: ${JSON.stringify({
        q: prior_snapshot.conversation_quality_score,
        c: prior_snapshot.closing_probability,
        a: prior_snapshot.appointment_probability,
        r: prior_snapshot.resistance_level,
        s: prior_snapshot.stress_indicator_level,
        p: prior_snapshot.positive_signal_level,
        d: prior_snapshot.seller_dominance,
      })}\n\n`;
    }

    userMessageContent.push({
      type: "text",
      text: `${priorPart}${trendPart}Gesprächszeit: ${ts_seconds}s.

Aufgabe:
1) Transkribiere den neuen Audio-Chunk präzise mit Sprecher-Markern (agent: / customer:).
   Achte besonders auf das Domänen-Glossar (Inkasso). Bei undeutlichem Audio
   lieber leeres Transkript als Halluzination.
2) Höre auf Prosodie (Tempo, Pausen, Lautstärke, Stimmlage) und notiere nur
   tatsächlich hörbare Veränderungen in prosody_notes.
3) Extrahiere Signale ausschließlich mit wörtlicher Belegphrase im Feld
   evidence_quote. Ohne Beleg KEIN Signal.
4) Rufe submit_live_snapshot auf. Halte recommended_action und suggested_phrase
   strikt auf je 1 Satz. Vermeide jede Form von Emotionsdiagnose.`,
    });

    if (audio_base64) {
      const fmt = String(audio_format || "webm").toLowerCase();
      userMessageContent.push({
        type: "input_audio",
        input_audio: { data: audio_base64, format: fmt },
      });
    }

    // Call AI gateway with hard timeout, plus ONE retry on Abort/5xx so a
    // single latency spike does not propagate as a fallback to the UI.
    const difficulty = await difficultyPromise;
    const systemWithDifficulty = `${SYSTEM}\n\n${difficulty.instruction}\n\n${PROMPT_INJECTION_SYSTEM_HINT}`;
    const aiBody = JSON.stringify({
      model: endpoint.model,
      messages: [
        { role: "system", content: systemWithDifficulty },
        { role: "user", content: userMessageContent },
      ],
      tools: [TOOL],
      tool_choice: { type: "function", function: { name: "submit_live_snapshot" } },
    });
    async function callGateway(timeoutMs: number): Promise<{ resp?: Response; aborted?: boolean; netError?: boolean }> {
      const ctrl = new AbortController();
      const tt = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const resp = await fetch(endpoint.url, {
          method: "POST",
          signal: ctrl.signal,
          headers: endpoint.headers,
          body: aiBody,
        });
        return { resp };
      } catch (e) {
        return { aborted: (e as any)?.name === "AbortError", netError: true };
      } finally {
        clearTimeout(tt);
      }
    }

    let attempt = await callGateway(AI_TIMEOUT_MS);
    const transient =
      attempt.netError ||
      (attempt.resp && (attempt.resp.status === 429 || attempt.resp.status >= 500));
    if (transient) {
      await new Promise((r) => setTimeout(r, 600));
      attempt = await callGateway(AI_RETRY_TIMEOUT_MS);
    }

    const lastForFallback = trendSnaps[trendSnaps.length - 1] ?? prior_snapshot;

    if (!attempt.resp) {
      const reason = attempt.aborted ? "ai_timeout" : "ai_network_error";
      endpoint.logUsage(0, 0, reason).catch(() => {});
      const partial = await persistFallback(adminClient, {
        organization_id, recording_id, case_id, user_id: user.id, session_key, ts_seconds,
        prior_snapshot: lastForFallback, reason,
      });
      return jres({ ok: false, error_code: reason, snapshot: partial }, 200);
    }

    const aiResp = attempt.resp;
    if (aiResp.status === 429) {
      endpoint.logUsage(0, 0, "ai_rate_limited").catch(() => {});
      const partial = await persistFallback(adminClient, { organization_id, recording_id, case_id, user_id: user.id, session_key, ts_seconds, prior_snapshot: lastForFallback, reason: "ai_rate_limited" });
      return jres({ ok: false, error_code: "ai_rate_limited", snapshot: partial }, 200);
    }
    if (aiResp.status === 402) {
      endpoint.logUsage(0, 0, "ai_no_credit").catch(() => {});
      const partial = await persistFallback(adminClient, { organization_id, recording_id, case_id, user_id: user.id, session_key, ts_seconds, prior_snapshot: lastForFallback, reason: "ai_no_credit" });
      return jres({ ok: false, error_code: "ai_no_credit", snapshot: partial }, 200);
    }
    if (!aiResp.ok) {
      const t = await aiResp.text();
      console.error("AI gateway error", aiResp.status, t);
      endpoint.logUsage(0, 0, `ai_error_${aiResp.status}`).catch(() => {});
      const partial = await persistFallback(adminClient, { organization_id, recording_id, case_id, user_id: user.id, session_key, ts_seconds, prior_snapshot: lastForFallback, reason: `ai_error_${aiResp.status}` });
      return jres({ ok: false, error_code: "ai_error", snapshot: partial }, 200);
    }


    const aiJson = await aiResp.json();
    const usage = aiJson?.usage ?? {};
    endpoint.logUsage(
      usage.prompt_tokens ?? usage.input_tokens ?? 0,
      usage.completion_tokens ?? usage.output_tokens ?? 0,
      null,
    ).catch(() => {});
    const call = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    if (!call) {
      const partial = await persistFallback(adminClient, { organization_id, recording_id, case_id, user_id: user.id, session_key, ts_seconds, prior_snapshot: lastForFallback, reason: "no_tool_call" });
      return jres({ ok: false, error_code: "no_tool_call", snapshot: partial }, 200);
    }
    let args: any = {};
    try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* noop */ }

    // Normalize evidence-grounded signals → keep only those WITH a quote.
    // Persist as compact strings so the existing text[] column carries the
    // semantic payload without a schema migration:
    //   "tag|speaker|conf|quote"
    const rawSignals: any[] = Array.isArray(args.detected_signals) ? args.detected_signals : [];
    const groundedSignals: string[] = [];
    const signalsRich: any[] = [];
    for (const s of rawSignals.slice(0, 5)) {
      if (!s || typeof s !== "object") continue;
      const tag = typeof s.tag === "string" ? s.tag.trim() : "";
      const speaker = s.speaker === "agent" ? "agent" : "customer";
      const quote = typeof s.evidence_quote === "string" ? s.evidence_quote.trim() : "";
      const conf = typeof s.confidence === "number" ? Math.max(0, Math.min(1, s.confidence)) : null;
      if (!tag || !quote) continue; // hard rule: no quote → drop signal
      const safeQuote = quote.replace(/\|/g, "/").slice(0, 120);
      const cs = conf == null ? "" : conf.toFixed(2);
      groundedSignals.push(`${tag}|${speaker}|${cs}|${safeQuote}`);
      signalsRich.push({ tag, speaker, confidence: conf, evidence_quote: safeQuote });
    }

    const prosodyNotes: string[] = Array.isArray(args.prosody_notes)
      ? args.prosody_notes.filter((x: any) => typeof x === "string" && x.trim()).slice(0, 4).map((x: string) => x.trim().slice(0, 140))
      : [];

    // Compose explanation enriched with main evidence + prosody (max ~160 chars)
    const baseExplanation = trimText(args.explanation, 140) ?? "";
    const mainEvidence = signalsRich[0]?.evidence_quote;
    let explanationOut = baseExplanation;
    if (mainEvidence && !baseExplanation.includes(mainEvidence)) {
      const merged = `${baseExplanation} Beleg: „${mainEvidence}".`.trim();
      explanationOut = merged.length > 240 ? merged.slice(0, 239) + "…" : merged;
    }
    if (prosodyNotes.length > 0) {
      const pn = ` Prosodie: ${prosodyNotes[0]}.`;
      if ((explanationOut?.length ?? 0) + pn.length <= 320) explanationOut = (explanationOut ?? "") + pn;
    }

    const row = {
      organization_id,
      recording_id,
      case_id,
      user_id: user.id,
      session_key,
      ts_seconds,
      conversation_quality_score: clampInt(args.conversation_quality_score),
      closing_probability: clampInt(args.closing_probability),
      appointment_probability: clampInt(args.appointment_probability),
      resistance_level: clampInt(args.resistance_level),
      stress_indicator_level: clampInt(args.stress_indicator_level),
      positive_signal_level: clampInt(args.positive_signal_level),
      seller_dominance: clampInt(args.seller_dominance),
      customer_openness: clampInt(args.customer_openness),
      detected_signals: groundedSignals,
      detected_objection: trimText(args.detected_objection, 32),
      detected_buying_signal: trimText(args.detected_buying_signal, 32),
      current_risk: trimText(args.current_risk, 160),
      recommended_action: trimText(args.recommended_action, 140),
      suggested_phrase: trimText(args.suggested_phrase, 200),
      confidence: typeof args.confidence === "number" ? Math.max(0, Math.min(1, args.confidence)) : null,
      explanation: explanationOut ? explanationOut.slice(0, 320) : null,
      transcript_delta: trimText(args.transcript_delta, 4000),
      model_used: endpoint.model,
      uncertainty_detected: !!args.uncertainty_detected,
      uncertainty_phrase: trimText(args.uncertainty_phrase, 200),
      uncertainty_confidence: typeof args.uncertainty_confidence === "number"
        ? Math.max(0, Math.min(1, args.uncertainty_confidence)) : null,
      conversation_stalled: !!args.conversation_stalled,
      stall_duration_sec: typeof args.stall_duration_sec === "number"
        ? Math.max(0, Math.min(120, Math.round(args.stall_duration_sec))) : null,
      personality_signals: normalizePersonalitySignals(args.personality_signals),
      proactive_hint: trimText(args.proactive_hint, 200),
    };

    // Personality profile akkumulieren (call_sessions via session_key)
    try {
      await accumulatePersonality(adminClient, session_key, row.personality_signals as any);
      // Uncertainty / Stall events anhängen
      if (row.uncertainty_detected || row.conversation_stalled) {
        await appendSessionEvents(adminClient, session_key, {
          uncertainty: row.uncertainty_detected ? {
            ts: ts_seconds, phrase: row.uncertainty_phrase,
            confidence: row.uncertainty_confidence, hint: row.proactive_hint,
          } : null,
          stall: row.conversation_stalled ? {
            ts: ts_seconds, duration_sec: row.stall_duration_sec, hint: row.proactive_hint,
          } : null,
        });
      }
    } catch (e) {
      console.error("personality/event accumulation failed", e);
    };

    // ─── Live Playbook-Matching ──────────────────────────────────────
    // Wir matchen die Trigger-Phrasen aus dem aktiven Playbook gegen das,
    // was der Kunde GERADE gesagt hat (transcript_delta + letzte ~400 Zeichen
    // des Vorlauf-Transkripts), damit Vorschläge mit minimaler Latenz auf das
    // gesprochene Wort des Interessenten erscheinen.
    let playbookMatch: any = null;
    try {
      const { data: pbEntries } = await playbookEntriesPromise;
      const customerWindow = buildCustomerWindow(
        row.transcript_delta ?? "",
        String(prior_transcript ?? ""),
      );
      if (pbEntries && pbEntries.length && customerWindow) {
        playbookMatch = matchPlaybookEntry(pbEntries as any[], customerWindow, {
          objectionHint: row.detected_objection,
          buyingHint: row.detected_buying_signal,
        });
        if (playbookMatch?.id) {
          // fire-and-forget usage increment
          adminClient.rpc("increment_playbook_entry_usage", { _entry_id: playbookMatch.id })
            .then(() => {}, (e: any) => console.error("usage_count rpc failed", e?.message));
        }
      }
    } catch (e) {
      console.error("playbook match failed", e);
    }

    const { data: inserted, error: insErr } = await adminClient
      .from("live_call_intelligence_snapshots")
      .insert(row).select("*").single();
    if (insErr) {
      console.error("insert snapshot failed", insErr);
      return jres({ ok: true, snapshot: row, persist_error: insErr.message, signals_rich: signalsRich, prosody_notes: prosodyNotes, playbook_match: playbookMatch }, 200);
    }

    return jres({ ok: true, snapshot: inserted ?? row, signals_rich: signalsRich, prosody_notes: prosodyNotes, playbook_match: playbookMatch }, 200);
  } catch (e) {
    console.error("live-call-intelligence fatal", e);
    return jerr(e instanceof Error ? e.message : "unknown", 500, "internal");
  }
});

function clampInt(v: any): number | null {
  if (typeof v !== "number" || Number.isNaN(v)) return null;
  return Math.max(0, Math.min(100, Math.round(v)));
}
function trimText(v: any, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

// Persist a fallback snapshot that carries forward prior scores and an error
// note. Never invents values — always anchored on the last real snapshot.
async function persistFallback(adminClient: any, p: {
  organization_id: string; recording_id: string | null; case_id: string | null;
  user_id: string; session_key: string; ts_seconds: number;
  prior_snapshot: any; reason: string;
}) {
  const reasonText: Record<string, string> = {
    ai_timeout: "Auswertung übersprungen — KI-Antwort verzögert.",
    ai_network_error: "Auswertung übersprungen — Netzwerkfehler.",
    ai_rate_limited: "Auswertung übersprungen — Rate-Limit erreicht.",
    ai_no_credit: "Auswertung übersprungen — KI-Guthaben aufgebraucht.",
    no_tool_call: "Auswertung unvollständig — KI lieferte keinen Snapshot.",
  };
  const row: any = {
    organization_id: p.organization_id,
    recording_id: p.recording_id,
    case_id: p.case_id,
    user_id: p.user_id,
    session_key: p.session_key,
    ts_seconds: p.ts_seconds,
    conversation_quality_score: p.prior_snapshot?.conversation_quality_score ?? null,
    closing_probability: p.prior_snapshot?.closing_probability ?? null,
    appointment_probability: p.prior_snapshot?.appointment_probability ?? null,
    resistance_level: p.prior_snapshot?.resistance_level ?? null,
    stress_indicator_level: p.prior_snapshot?.stress_indicator_level ?? null,
    positive_signal_level: p.prior_snapshot?.positive_signal_level ?? null,
    seller_dominance: p.prior_snapshot?.seller_dominance ?? null,
    customer_openness: p.prior_snapshot?.customer_openness ?? null,
    detected_signals: [p.reason],
    detected_objection: null,
    detected_buying_signal: null,
    current_risk: null,
    recommended_action: reasonText[p.reason] ?? "Auswertung übersprungen — bitte erneut versuchen.",
    suggested_phrase: null,
    confidence: 0,
    explanation: reasonText[p.reason] ?? p.reason,
    transcript_delta: null,
    model_used: `fallback:${p.reason}`,
  };
  try {
    const { data } = await adminClient
      .from("live_call_intelligence_snapshots")
      .insert(row).select("*").single();
    return data ?? row;
  } catch (e) {
    console.error("fallback insert failed", e);
    return row;
  }
}

function buildCustomerWindow(deltaRaw: string, priorRaw: string): string {
  const combined = `${(priorRaw || "").slice(-400)}\n${deltaRaw || ""}`;
  const lines = combined.split(/\r?\n/);
  const customerLines: string[] = [];
  for (const ln of lines) {
    const m = ln.match(/^\s*(customer|kunde|client)\s*:\s*(.*)$/i);
    if (m) customerLines.push(m[2]);
  }
  return (customerLines.length ? customerLines.join(" ") : combined).toLowerCase();
}

function matchPlaybookEntry(
  entries: any[], customerWindow: string,
  hints: { objectionHint?: string | null; buyingHint?: string | null },
): any | null {
  const objHint = (hints.objectionHint || "").toLowerCase();
  const buyHint = (hints.buyingHint || "").toLowerCase();
  const hits: { entry: any; trigger: string; score: number }[] = [];
  for (const e of entries) {
    const triggers: string[] = Array.isArray(e.trigger_phrases) ? e.trigger_phrases : [];
    let bestTrigger = "";
    for (const t of triggers) {
      const tl = String(t || "").toLowerCase();
      if (tl.length < 3) continue;
      if (customerWindow.includes(tl) && tl.length > bestTrigger.length) bestTrigger = tl;
    }
    if (!bestTrigger) continue;
    let score = bestTrigger.length;
    const ot = String(e.objection_type || "").toLowerCase();
    if (objHint && objHint !== "none") {
      if (ot === "preis" && objHint === "price") score += 20;
      if (ot === "timing" && objHint === "timing") score += 20;
      if (ot === "vertrauen" && (objHint === "trust" || objHint === "risk")) score += 20;
      if (ot === "intern" && objHint === "authority") score += 20;
      if (ot === "bedarf" && objHint === "priority") score += 20;
    }
    if (buyHint && buyHint !== "none" && ot === "abschluss") score += 25;
    hits.push({ entry: e, trigger: bestTrigger, score });
  }
  if (!hits.length) return null;
  hits.sort((a, b) => b.score - a.score);
  const top = hits[0];
  const r = top.entry.responses;
  const responses: string[] = Array.isArray(r) ? r : (typeof r === "string" ? (() => { try { const v = JSON.parse(r); return Array.isArray(v) ? v : []; } catch { return []; } })() : []);
  return {
    id: top.entry.id,
    objection_type: top.entry.objection_type,
    trigger_matched: top.trigger,
    responses: responses.slice(0, 4),
    primary_response: responses[0] ?? null,
    playbook_id: top.entry.playbook_id,
    playbook_name: top.entry.playbooks?.name ?? null,
    score: top.score,
  };
}

function jres(body: any, status: number) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
function jerr(msg: string, status: number, code = "error") {
  return new Response(JSON.stringify({ ok: false, error: msg, error_code: code }), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ─── v0.534 — Persönlichkeit, Unsicherheit, Stau-Akkumulation ──────
const ALLOWED_STYLES = ["analytisch", "expressiv", "treibend", "harmonisch"] as const;
const ALLOWED_PACE = ["schnell", "bedächtig", "unbekannt"] as const;

function normalizePersonalitySignals(raw: any): any {
  if (!raw || typeof raw !== "object") return {};
  const style = typeof raw.observed_style === "string" && (ALLOWED_STYLES as readonly string[]).includes(raw.observed_style.toLowerCase())
    ? raw.observed_style.toLowerCase() : null;
  const pace = typeof raw.pace === "string" && (ALLOWED_PACE as readonly string[]).includes(raw.pace.toLowerCase())
    ? raw.pace.toLowerCase() : "unbekannt";
  const newSignal = typeof raw.new_signal === "string" ? raw.new_signal.trim().slice(0, 200) : null;
  const conf = typeof raw.confidence === "number" ? Math.max(0, Math.min(1, raw.confidence)) : null;
  return { observed_style: style, pace, new_signal: newSignal || null, confidence: conf };
}

async function accumulatePersonality(adminClient: any, sessionKey: string, signal: any) {
  if (!signal?.observed_style || (signal.confidence ?? 0) < 0.4) return;
  // session_key in this app maps to call_sessions.twilio_call_sid OR a free session_key.
  // We try to find the matching call_session by twilio_call_sid first.
  const { data: session } = await adminClient
    .from("call_sessions")
    .select("id, personality_profile")
    .eq("twilio_call_sid", sessionKey)
    .maybeSingle();
  if (!session) return;
  const prev = (session.personality_profile && typeof session.personality_profile === "object")
    ? session.personality_profile : {};
  const counts = { ...(prev.style_counts ?? { analytisch: 0, expressiv: 0, treibend: 0, harmonisch: 0 }) };
  counts[signal.observed_style] = (counts[signal.observed_style] ?? 0) + 1;
  const dominant = Object.entries(counts).sort((a: any, b: any) => b[1] - a[1])[0]?.[0] ?? null;
  const keySignals = [signal.new_signal, ...((prev.key_signals ?? []) as string[])]
    .filter(Boolean).slice(0, 5);
  const total = Object.values(counts).reduce((a: any, b: any) => a + b, 0);
  const profile = {
    dominant_style: dominant,
    style_counts: counts,
    communication_pace: signal.pace ?? prev.communication_pace ?? null,
    key_signals: keySignals,
    confidence: Math.min(total / 10, 1.0),
  };
  await adminClient.from("call_sessions").update({ personality_profile: profile }).eq("id", session.id);
}

async function appendSessionEvents(
  adminClient: any, sessionKey: string,
  ev: { uncertainty: any | null; stall: any | null },
) {
  const { data: session } = await adminClient
    .from("call_sessions")
    .select("id, uncertainty_events, stall_events")
    .eq("twilio_call_sid", sessionKey)
    .maybeSingle();
  if (!session) return;
  const update: any = {};
  if (ev.uncertainty) {
    const arr = Array.isArray(session.uncertainty_events) ? session.uncertainty_events : [];
    update.uncertainty_events = [...arr, ev.uncertainty].slice(-50);
  }
  if (ev.stall) {
    const arr = Array.isArray(session.stall_events) ? session.stall_events : [];
    update.stall_events = [...arr, ev.stall].slice(-50);
  }
  if (Object.keys(update).length) {
    await adminClient.from("call_sessions").update(update).eq("id", session.id);
  }
}
