// Server-Functions für das Sparring/Einwand-Drill-Modul.
// Audio-Transkription + Scoring laufen serverseitig über das Lovable AI Gateway.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SALES_PRINCIPLES_SHORT } from "@/lib/sales-knowledge";
import {
  ROLES,
  FRAMEWORKS,
  buildSystemPrompt,
  getRole,
  getFramework,
  DEFAULT_REALTIME_MODEL,
  DEFAULT_VOICE,
  type SparringMode,
} from "@/lib/sparring-config";

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

function key() {
  const k = process.env.LOVABLE_API_KEY;
  if (!k) throw new Error("LOVABLE_API_KEY fehlt");
  return k;
}

async function activeOrgId(supabase: any, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) throw new Error("Keine aktive Organisation gefunden");
  return data.organization_id as string;
}

// ──────────────────────────────────────────────────────────────────────
// 1) Drill-Set laden — zufällige aktive Einwände (global + Org)
// ──────────────────────────────────────────────────────────────────────
const fetchSetSchema = z.object({
  count: z.number().int().min(1).max(15).default(8),
  difficulty: z.number().int().min(1).max(5).optional(),
  seedId: z.string().uuid().optional(),
  seedIds: z.array(z.string().uuid()).max(10).optional(),
});

export const fetchDrillSet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => fetchSetSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    let q = supabase
      .from("objection_library")
      .select("id, text, category, difficulty, ideal_response_structure, example_response")
      .eq("is_active", true);
    if (data.difficulty) q = q.eq("difficulty", data.difficulty);
    const { data: rows, error } = await q.limit(80);
    if (error) throw new Error(error.message);
    let shuffled = (rows ?? []).sort(() => Math.random() - 0.5).slice(0, data.count);

    const seedIdList: string[] = [];
    if (data.seedIds && data.seedIds.length > 0) seedIdList.push(...data.seedIds);
    else if (data.seedId) seedIdList.push(data.seedId);

    if (seedIdList.length > 0) {
      const { data: seeds } = await supabase
        .from("objection_library")
        .select("id, text, category, difficulty, ideal_response_structure, example_response")
        .in("id", seedIdList);
      const ordered = seedIdList
        .map((id) => (seeds ?? []).find((s: any) => s.id === id))
        .filter(Boolean) as any[];
      const seenIds = new Set(ordered.map((o) => o.id));
      shuffled = [
        ...ordered,
        ...shuffled.filter((r: any) => !seenIds.has(r.id)),
      ].slice(0, Math.max(data.count, ordered.length));
    }
    return { objections: shuffled };
  });

// ──────────────────────────────────────────────────────────────────────
// 1b) Einwand aus Real-Call in die Org-Bibliothek übernehmen + Drill-ID liefern
// ──────────────────────────────────────────────────────────────────────
const seedFromCallSchema = z.object({
  text: z.string().min(5).max(500),
  category: z.string().min(1).max(60).default("aus_real_call"),
  difficulty: z.number().int().min(1).max(5).default(3),
});

export const seedObjectionFromCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => seedFromCallSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const organizationId = await activeOrgId(supabase, userId);
    const normalized = data.text.trim().slice(0, 500);

    // Deduplicate per org: same text (case-insensitive) reuses existing row
    const { data: existing } = await supabase
      .from("objection_library")
      .select("id")
      .eq("organization_id", organizationId)
      .ilike("text", normalized)
      .limit(1)
      .maybeSingle();
    if (existing?.id) return { objectionId: existing.id as string, reused: true };

    const { data: row, error } = await supabase
      .from("objection_library")
      .insert({
        organization_id: organizationId,
        text: normalized,
        category: data.category,
        difficulty: data.difficulty,
        ideal_response_structure:
          "1) Anerkennen (kurz, ohne Abwehr). 2) Verstehen (präzise Rückfrage). 3) Umrahmen (Wert/Perspektive verankern). 4) Abschließen (konkreter nächster Schritt).",
        example_response: null,
        is_active: true,
      })
      .select("id")
      .single();
    if (error || !row) throw new Error(error?.message || "Konnte Einwand nicht speichern");
    return { objectionId: row.id as string, reused: false };
  });

// ──────────────────────────────────────────────────────────────────────
// 1c) Trainingsplan aus Real-Call-Schwächen bauen (Top-N → seed-Liste)
// ──────────────────────────────────────────────────────────────────────
const buildPlanSchema = z.object({
  days: z.number().int().min(7).max(180).default(30),
  topN: z.number().int().min(1).max(5).default(3),
  scope: z.enum(["me", "org"]).default("me"),
});

export const buildTrainingPlanFromCalls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => buildPlanSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const organizationId = await activeOrgId(supabase, userId);
    const since = new Date(Date.now() - data.days * 86400_000).toISOString();

    let q = supabase
      .from("call_sessions")
      .select("user_id, analysis")
      .gte("started_at", since)
      .not("analysis", "is", null)
      .limit(500);
    if (data.scope === "me") q = q.eq("user_id", userId);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    const counts = new Map<string, { text: string; count: number }>();
    for (const r of (rows ?? []) as { analysis: { weaknesses?: string[]; coaching_tips?: string[] } | null }[]) {
      const items = [
        ...(r.analysis?.weaknesses ?? []),
        ...(r.analysis?.coaching_tips ?? []),
      ];
      for (const raw of items) {
        const text = (raw ?? "").trim();
        if (text.length < 8) continue;
        const key = text.toLowerCase().slice(0, 100);
        const cur = counts.get(key);
        if (cur) cur.count += 1;
        else counts.set(key, { text: text.slice(0, 240), count: 1 });
      }
    }
    const top = Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, data.topN);

    if (top.length === 0) return { seedIds: [], items: [] as { text: string; count: number }[] };

    // Seed each as an objection (dedup per org by ilike text)
    const seedIds: string[] = [];
    for (const t of top) {
      const normalized = t.text.slice(0, 500);
      const { data: existing } = await supabase
        .from("objection_library")
        .select("id")
        .eq("organization_id", organizationId)
        .ilike("text", normalized)
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        seedIds.push(existing.id as string);
        continue;
      }
      const { data: row, error: insErr } = await supabase
        .from("objection_library")
        .insert({
          organization_id: organizationId,
          text: normalized,
          category: "aus_real_call",
          difficulty: 3,
          ideal_response_structure:
            "1) Anerkennen. 2) Ursache klären. 3) Mit Wert / Beweis kontern. 4) Konkreten nächsten Schritt vorschlagen.",
          example_response: null,
          is_active: true,
        })
        .select("id")
        .single();
      if (!insErr && row) seedIds.push(row.id as string);
    }
    return { seedIds, items: top };
  });

// ──────────────────────────────────────────────────────────────────────
// 1d) Coach-Dashboard: Top-5 Potentiale pro Team-Mitglied
// ──────────────────────────────────────────────────────────────────────
async function assertCoach(supabase: any, userId: string, organizationId: string) {
  const { data } = await supabase
    .from("organization_members")
    .select("roles!inner(name)")
    .eq("user_id", userId)
    .eq("organization_id", organizationId)
    .eq("status", "active")
    .maybeSingle();
  const name = (data as any)?.roles?.name;
  if (!["Super Admin", "Admin", "Sales Manager"].includes(name)) {
    throw new Error("Nur Coaches (Super Admin, Admin, Sales Manager) haben Zugriff.");
  }
}

const teamPotentialeSchema = z.object({
  days: z.number().int().min(7).max(180).default(30),
  perUserTopN: z.number().int().min(1).max(10).default(5),
});

export const fetchTeamPotentiale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => teamPotentialeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const organizationId = await activeOrgId(supabase, userId);
    await assertCoach(supabase, userId, organizationId);
    const since = new Date(Date.now() - data.days * 86400_000).toISOString();

    // Members of org (active) + profile lookup
    const { data: members } = await supabase
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", organizationId)
      .eq("status", "active");

    const memberIds = (members ?? []).map((m: any) => m.user_id as string);
    const byUser = new Map<string, { name: string; email: string | null }>();
    if (memberIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", memberIds);
      for (const p of (profs ?? []) as { id: string; full_name: string | null; email: string | null }[]) {
        byUser.set(p.id, { name: p.full_name ?? p.email ?? "Unbekannt", email: p.email });
      }
      for (const id of memberIds) {
        if (!byUser.has(id)) byUser.set(id, { name: "Unbekannt", email: null });
      }
    }

    // Real-call analyses (org-scoped via RLS — coach sees own org)
    const { data: calls } = await supabase
      .from("call_sessions")
      .select("user_id, analysis")
      .gte("started_at", since)
      .not("analysis", "is", null)
      .limit(2000);

    // Drill improvements (org-scoped)
    const { data: drills } = await supabase
      .from("drill_attempts")
      .select("user_id, score, improvements")
      .gte("created_at", since)
      .limit(2000);

    type Bucket = {
      userId: string;
      name: string;
      email: string | null;
      callsCount: number;
      callAvg: number;
      drillsCount: number;
      drillAvg: number;
      potentialeMap: Map<string, { text: string; count: number }>;
    };
    const buckets = new Map<string, Bucket>();
    const ensure = (uid: string): Bucket => {
      let b = buckets.get(uid);
      if (!b) {
        const meta = byUser.get(uid) ?? { name: "Unbekannt", email: null };
        b = {
          userId: uid,
          name: meta.name,
          email: meta.email,
          callsCount: 0,
          callAvg: 0,
          drillsCount: 0,
          drillAvg: 0,
          potentialeMap: new Map(),
        };
        buckets.set(uid, b);
      }
      return b;
    };

    const callSums = new Map<string, { sum: number; count: number }>();
    for (const c of (calls ?? []) as { user_id: string; analysis: { overall_score?: number; weaknesses?: string[]; coaching_tips?: string[] } | null }[]) {
      const b = ensure(c.user_id);
      b.callsCount += 1;
      const ov = c.analysis?.overall_score;
      if (typeof ov === "number") {
        const s = callSums.get(c.user_id) ?? { sum: 0, count: 0 };
        s.sum += ov;
        s.count += 1;
        callSums.set(c.user_id, s);
      }
      for (const raw of [...(c.analysis?.weaknesses ?? []), ...(c.analysis?.coaching_tips ?? [])]) {
        const text = (raw ?? "").trim();
        if (text.length < 8) continue;
        const key = text.toLowerCase().slice(0, 100);
        const cur = b.potentialeMap.get(key);
        if (cur) cur.count += 1;
        else b.potentialeMap.set(key, { text: text.slice(0, 240), count: 1 });
      }
    }
    const drillSums = new Map<string, { sum: number; count: number }>();
    for (const d of (drills ?? []) as { user_id: string; score: number; improvements: string[] | null }[]) {
      const b = ensure(d.user_id);
      b.drillsCount += 1;
      const s = drillSums.get(d.user_id) ?? { sum: 0, count: 0 };
      s.sum += d.score;
      s.count += 1;
      drillSums.set(d.user_id, s);
      for (const raw of d.improvements ?? []) {
        const text = (raw ?? "").trim();
        if (text.length < 8) continue;
        const key = text.toLowerCase().slice(0, 100);
        const cur = b.potentialeMap.get(key);
        if (cur) cur.count += 1;
        else b.potentialeMap.set(key, { text: text.slice(0, 240), count: 1 });
      }
    }

    const members_out = Array.from(buckets.values()).map((b) => {
      const cs = callSums.get(b.userId);
      const ds = drillSums.get(b.userId);
      return {
        userId: b.userId,
        name: b.name,
        email: b.email,
        callsCount: b.callsCount,
        callAvg: cs ? Math.round(cs.sum / cs.count) : 0,
        drillsCount: b.drillsCount,
        drillAvg: ds ? Math.round(ds.sum / ds.count) : 0,
        potentiale: Array.from(b.potentialeMap.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, data.perUserTopN),
      };
    }).sort((a, b) => (b.callsCount + b.drillsCount) - (a.callsCount + a.drillsCount));

    return { members: members_out, days: data.days };
  });

// ──────────────────────────────────────────────────────────────────────
// 1e) Coach: Trainingsplan zuweisen (seedet Top-Potentiale + erstellt Assignment)
// ──────────────────────────────────────────────────────────────────────
const assignPlanSchema = z.object({
  targetUserId: z.string().uuid(),
  potentiale: z.array(z.object({ text: z.string().min(5).max(500), count: z.number().int().nonnegative() })).min(1).max(10),
  note: z.string().max(500).optional(),
});

export const assignTrainingPlanFromPotentiale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => assignPlanSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const organizationId = await activeOrgId(supabase, userId);
    await assertCoach(supabase, userId, organizationId);

    const seedIds: string[] = [];
    for (const p of data.potentiale) {
      const normalized = p.text.trim().slice(0, 500);
      const { data: existing } = await supabase
        .from("objection_library")
        .select("id")
        .eq("organization_id", organizationId)
        .ilike("text", normalized)
        .limit(1)
        .maybeSingle();
      if (existing?.id) { seedIds.push(existing.id as string); continue; }
      const { data: row, error: insErr } = await supabase
        .from("objection_library")
        .insert({
          organization_id: organizationId,
          text: normalized,
          category: "potential_real_call",
          difficulty: 3,
          ideal_response_structure:
            "1) Anerkennen. 2) Ursache klären. 3) Mit Wert / Beweis kontern. 4) Konkreten nächsten Schritt vorschlagen.",
          example_response: null,
          is_active: true,
        })
        .select("id")
        .single();
      if (!insErr && row) seedIds.push(row.id as string);
    }
    if (seedIds.length === 0) throw new Error("Konnte keine Einwände als Drill seeden.");

    const { data: plan, error: planErr } = await supabase
      .from("assigned_drill_plans")
      .insert({
        organization_id: organizationId,
        assigned_by: userId,
        assigned_to: data.targetUserId,
        seed_ids: seedIds,
        potentiale: data.potentiale,
        note: data.note ?? null,
        status: "pending",
      })
      .select("id")
      .single();
    if (planErr || !plan) throw new Error(planErr?.message || "Plan konnte nicht zugewiesen werden.");

    // Fire-and-forget: Benachrichtigungsmail an Empfänger:in
    try {
      const { sendNotificationEmail } = await import("@/lib/email/send-notification.server");
      const [{ data: recipient }, { data: coach }] = await Promise.all([
        supabase.from("profiles").select("email, full_name").eq("id", data.targetUserId).maybeSingle(),
        supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
      ]);
      if (recipient?.email) {
        const topItems = data.potentiale.slice(0, 5).map((p) => `• ${p.text}`).join("\n");
        const coachName = coach?.full_name || "Dein Coach";
        const noteLine = data.note ? `\n\nNotiz vom Coach: „${data.note}"` : "";
        await sendNotificationEmail({
          to: recipient.email,
          idempotencyKey: `plan-assigned-${plan.id}`,
          templateData: {
            title: "Neuer Trainingsplan von deinem Coach",
            recipientName: recipient.full_name || undefined,
            body:
              `${coachName} hat dir einen Trainingsplan mit ${seedIds.length} Einwand-Drills zugewiesen.\n\n` +
              `Top-Potentiale:\n${topItems}${noteLine}\n\nStarte den Plan direkt im Drill-Modul.`,
            link: "/sparring/drill",
          },
        });
      }
    } catch (e) {
      console.error("[assignTrainingPlanFromPotentiale] email enqueue failed (non-blocking)", e);
    }

    return { planId: plan.id as string, seedIds };
  });

// ──────────────────────────────────────────────────────────────────────
// 1f) Drill-User: eigene zugewiesene Pläne abrufen / Status setzen
// ──────────────────────────────────────────────────────────────────────
export const listMyAssignedPlans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(() => ({}))
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("assigned_drill_plans")
      .select("id, assigned_by, seed_ids, potentiale, note, status, created_at, started_at, completed_at")
      .eq("assigned_to", userId)
      .in("status", ["pending", "started"])
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    return { plans: data ?? [] };
  });

const updatePlanStatusSchema = z.object({
  planId: z.string().uuid(),
  status: z.enum(["started", "completed", "dismissed"]),
});

export const updateAssignedPlanStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => updatePlanStatusSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const patch: { status: "started" | "completed" | "dismissed"; started_at?: string; completed_at?: string } = {
      status: data.status,
    };
    if (data.status === "started") patch.started_at = new Date().toISOString();
    if (data.status === "completed") patch.completed_at = new Date().toISOString();
    const { error } = await supabase
      .from("assigned_drill_plans")
      .update(patch)
      .eq("id", data.planId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });





// ──────────────────────────────────────────────────────────────────────
// 2) Audio transkribieren — base64-Audio aus Browser via Gemini Flash
// ──────────────────────────────────────────────────────────────────────
const transcribeSchema = z.object({
  audioBase64: z.string().min(50).max(8_000_000),
  mimeType: z.string().min(3).max(60).default("audio/webm"),
});

export const transcribeDrillAudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => transcribeSchema.parse(d))
  .handler(async ({ data }) => {
    const res = await fetch(GATEWAY, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "Du transkribierst eine kurze deutsche Sprachantwort eines Verkäufers auf einen Einwand. Antworte AUSSCHLIESSLICH mit dem reinen Transkripttext, ohne Anführungszeichen, ohne Markdown, ohne Erklärung.",
          },
          {
            role: "user",
            content: [
              {
                type: "input_audio",
                input_audio: {
                  data: data.audioBase64,
                  format: data.mimeType.includes("webm")
                    ? "webm"
                    : data.mimeType.includes("mp3")
                      ? "mp3"
                      : data.mimeType.includes("ogg")
                        ? "ogg"
                        : "wav",
                },
              },
              { type: "text", text: "Transkribiere genau, was gesagt wurde." },
            ],
          },
        ],
        temperature: 0,
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      console.error("transcribeDrillAudio", res.status, t);
      if (res.status === 429) return { error: "Rate-Limit erreicht — bitte kurz warten." };
      if (res.status === 402) return { error: "AI-Guthaben ausgeschöpft." };
      return { error: `Transkription fehlgeschlagen (${res.status}).` };
    }
    const j = (await res.json()) as any;
    const text: string = j?.choices?.[0]?.message?.content?.toString().trim() ?? "";
    return { text };
  });

// ──────────────────────────────────────────────────────────────────────
// 3) Antwort bewerten & Versuch speichern
// ──────────────────────────────────────────────────────────────────────
const evalSchema = z.object({
  objectionId: z.string().uuid(),
  userAnswer: z.string().min(1).max(4000),
});

const SCORING_TOOL = {
  type: "function",
  function: {
    name: "submit_drill_evaluation",
    description: "Strukturierte Bewertung der Verkäufer-Antwort auf einen Einwand.",
    parameters: {
      type: "object",
      properties: {
        score: {
          type: "integer",
          minimum: 0,
          maximum: 100,
          description: "Gesamtbewertung 0–100 nach der 4-Schritt-Einwandbehandlung.",
        },
        strengths: {
          type: "array",
          items: { type: "string", maxLength: 240 },
          minItems: 1,
          maxItems: 4,
          description: "Was war stark? Konkret, in einem Satz.",
        },
        improvements: {
          type: "array",
          items: { type: "string", maxLength: 240 },
          minItems: 1,
          maxItems: 4,
          description: "Was würde die Antwort verbessern? Konkret, umsetzbar.",
        },
        next_step_tip: {
          type: "string",
          maxLength: 300,
          description: "Konkreter nächster Schritt, den der Verkäufer in der Antwort hätte einbauen sollen.",
        },
      },
      required: ["score", "strengths", "improvements"],
    },
  },
};

export const evaluateAndStoreDrillAttempt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => evalSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Einwand laden (RLS prüft Zugriff)
    const { data: obj, error: objErr } = await supabase
      .from("objection_library")
      .select("id, text, category, difficulty, ideal_response_structure")
      .eq("id", data.objectionId)
      .maybeSingle();
    if (objErr || !obj) throw new Error("Einwand nicht gefunden oder nicht erlaubt.");

    const sys = `Du bist ein harter, fairer deutscher Vertriebs-Coach. Bewerte die Antwort eines Verkäufers auf einen Kunden-Einwand.

Bewertungslogik (4-Schritt-Einwandbehandlung):
1. Anerkennen ohne nachzugeben.
2. Ursache klären (echte Hürde vs. Vorwand).
3. Mit Wert oder Beweis kontern.
4. Direkt zum nächsten verbindlichen Schritt führen.

Sales-Anker (intern, nicht zitieren):
${SALES_PRINCIPLES_SHORT}

Sei fair, aber streng. Floskeln, Monologe, Rabatt-Reflexe, fehlende Konsequenzfrage oder fehlender nächster Schritt = Punktabzug.
Antworte AUSSCHLIESSLICH über das bereitgestellte Tool.`;

    const userPrompt = `EINWAND DES KUNDEN:
"${obj.text}"
Kategorie: ${obj.category} · Schwierigkeit ${obj.difficulty}/5

IDEAL-STRUKTUR (zur Orientierung, nicht wörtlich abgleichen):
${obj.ideal_response_structure}

ANTWORT DES VERKÄUFERS:
"${data.userAnswer}"

Bewerte die Antwort.`;

    const res = await fetch(GATEWAY, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: sys },
          { role: "user", content: userPrompt },
        ],
        tools: [SCORING_TOOL],
        tool_choice: { type: "function", function: { name: "submit_drill_evaluation" } },
        temperature: 0.2,
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      console.error("evaluateAndStoreDrillAttempt", res.status, t);
      if (res.status === 429) return { error: "Rate-Limit erreicht — bitte kurz warten." };
      if (res.status === 402) return { error: "AI-Guthaben ausgeschöpft." };
      return { error: `Bewertung fehlgeschlagen (${res.status}).` };
    }
    const j = (await res.json()) as any;
    const toolArgs = j?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    if (!toolArgs) return { error: "Bewertung lieferte keine strukturierte Antwort." };

    let parsed: { score: number; strengths: string[]; improvements: string[]; next_step_tip?: string };
    try {
      parsed = JSON.parse(toolArgs);
    } catch {
      return { error: "Bewertungs-Payload nicht lesbar." };
    }
    const score = Math.max(0, Math.min(100, Math.round(parsed.score)));

    const orgId = await activeOrgId(supabase, userId);
    const { error: insErr } = await supabase.from("drill_attempts").insert({
      organization_id: orgId,
      user_id: userId,
      objection_id: data.objectionId,
      transcript: data.userAnswer,
      score,
      strengths: parsed.strengths ?? [],
      improvements: parsed.improvements ?? [],
      next_step_tip: parsed.next_step_tip ?? null,
    });
    if (insErr) console.error("drill_attempts insert error", insErr);

    return {
      result: {
        score,
        strengths: parsed.strengths ?? [],
        improvements: parsed.improvements ?? [],
        nextStepTip: parsed.next_step_tip ?? null,
      },
    };
  });

// ──────────────────────────────────────────────────────────────────────
// 4) Analytics — aggregierte Drill-Performance (org-scoped)
// ──────────────────────────────────────────────────────────────────────
const analyticsSchema = z.object({
  scope: z.enum(["me", "org"]).default("me"),
  days: z.number().int().min(7).max(180).default(30),
});

export const fetchDrillAnalytics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => analyticsSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const since = new Date(Date.now() - data.days * 86400_000).toISOString();

    let q = supabase
      .from("drill_attempts")
      .select("id, user_id, score, strengths, improvements, created_at, objection:objection_library(category, difficulty)")
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(1000);

    if (data.scope === "me") q = q.eq("user_id", userId);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);

    type Row = {
      id: string;
      user_id: string;
      score: number;
      strengths: string[] | null;
      improvements: string[] | null;
      created_at: string;
      objection: { category: string; difficulty: number } | null;
    };
    const attempts = (rows ?? []) as Row[];

    // Heatmap: avg score per category
    const byCategory = new Map<string, { sum: number; count: number }>();
    for (const a of attempts) {
      const cat = a.objection?.category ?? "sonstige";
      const cur = byCategory.get(cat) ?? { sum: 0, count: 0 };
      cur.sum += a.score;
      cur.count += 1;
      byCategory.set(cat, cur);
    }
    const heatmap = Array.from(byCategory.entries())
      .map(([category, v]) => ({ category, avg: Math.round(v.sum / v.count), count: v.count }))
      .sort((a, b) => a.avg - b.avg);

    // Trend: daily avg
    const byDay = new Map<string, { sum: number; count: number }>();
    for (const a of attempts) {
      const day = a.created_at.slice(0, 10);
      const cur = byDay.get(day) ?? { sum: 0, count: 0 };
      cur.sum += a.score;
      cur.count += 1;
      byDay.set(day, cur);
    }
    const trend = Array.from(byDay.entries())
      .map(([day, v]) => ({ day, avg: Math.round(v.sum / v.count), count: v.count }))
      .sort((a, b) => a.day.localeCompare(b.day));

    // Top recurring improvements
    const impCounts = new Map<string, number>();
    for (const a of attempts) {
      for (const imp of a.improvements ?? []) {
        const key = imp.trim().toLowerCase().slice(0, 80);
        if (!key) continue;
        impCounts.set(key, (impCounts.get(key) ?? 0) + 1);
      }
    }
    const topImprovements = Array.from(impCounts.entries())
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Pattern hints (regelbasiert)
    const totalAttempts = attempts.length;
    const overallAvg = totalAttempts
      ? Math.round(attempts.reduce((s, a) => s + a.score, 0) / totalAttempts)
      : 0;
    const last7 = attempts.filter(a => Date.parse(a.created_at) > Date.now() - 7 * 86400_000);
    const prev7 = attempts.filter(a => {
      const t = Date.parse(a.created_at);
      return t <= Date.now() - 7 * 86400_000 && t > Date.now() - 14 * 86400_000;
    });
    const avg = (xs: Row[]) => xs.length ? xs.reduce((s, a) => s + a.score, 0) / xs.length : 0;
    const trendDelta = Math.round(avg(last7) - avg(prev7));

    const hints: { tone: "good" | "warn" | "info"; text: string }[] = [];
    if (totalAttempts === 0) {
      hints.push({ tone: "info", text: "Noch keine Drill-Versuche in diesem Zeitraum – starte mit 8 Runden Einwand-Training." });
    } else {
      if (overallAvg >= 80) hints.push({ tone: "good", text: `Starker Schnitt von ${overallAvg}/100 – Einwandbehandlung sitzt.` });
      else if (overallAvg < 60) hints.push({ tone: "warn", text: `Schnitt liegt bei ${overallAvg}/100 – Fokus auf 4-Schritt-Einwandbehandlung legen.` });
      const weakest = heatmap[0];
      if (weakest && weakest.avg < 65) hints.push({ tone: "warn", text: `Schwächste Kategorie: „${weakest.category}" (Ø ${weakest.avg}). Dedizierte Übungsrunden einplanen.` });
      if (trendDelta >= 8) hints.push({ tone: "good", text: `Verbesserung in den letzten 7 Tagen: +${trendDelta} Punkte ggü. Vorwoche.` });
      else if (trendDelta <= -8) hints.push({ tone: "warn", text: `Abfall ggü. Vorwoche: ${trendDelta} Punkte – Coaching-Termin sinnvoll.` });
      if (totalAttempts < 8) hints.push({ tone: "info", text: `Nur ${totalAttempts} Versuche – mehr Wiederholungen erhöhen die Aussagekraft.` });
      if (topImprovements[0] && topImprovements[0].count >= 3) {
        hints.push({ tone: "info", text: `Wiederkehrender Coaching-Hinweis: „${topImprovements[0].text}" (${topImprovements[0].count}×).` });
      }
    }

    // ── Real-Call KPIs (call_sessions) – shared KPI language with drills
    let callsQ = supabase
      .from("call_sessions")
      .select("id, user_id, started_at, analysis, lead_score_delta")
      .gte("started_at", since)
      .not("analysis", "is", null)
      .order("started_at", { ascending: true })
      .limit(500);
    if (data.scope === "me") callsQ = callsQ.eq("user_id", userId);
    const { data: callRows } = await callsQ;

    type CallRow = {
      id: string;
      user_id: string;
      started_at: string;
      lead_score_delta: number | null;
      analysis: {
        overall_score?: number;
        discovery_score?: number;
        objection_handling_score?: number;
        closing_score?: number;
        weaknesses?: string[];
        coaching_tips?: string[];
      } | null;
    };
    const calls = (callRows ?? []) as CallRow[];
    const callScores = calls.map(c => c.analysis?.overall_score).filter((n): n is number => typeof n === "number");
    const callAvg = callScores.length ? Math.round(callScores.reduce((s, n) => s + n, 0) / callScores.length) : 0;
    const callBreakdown = {
      discovery: avgField(calls, "discovery_score"),
      objection: avgField(calls, "objection_handling_score"),
      closing: avgField(calls, "closing_score"),
    };
    // Merge call coaching_tips/weaknesses into recurring improvements
    for (const c of calls) {
      for (const t of [...(c.analysis?.weaknesses ?? []), ...(c.analysis?.coaching_tips ?? [])]) {
        const key = t.trim().toLowerCase().slice(0, 80);
        if (!key) continue;
        impCounts.set(key, (impCounts.get(key) ?? 0) + 1);
      }
    }
    const mergedTopImprovements = Array.from(impCounts.entries())
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    if (calls.length >= 3 && Math.abs(callAvg - overallAvg) >= 15) {
      hints.push({
        tone: callAvg < overallAvg ? "warn" : "info",
        text: `Drill-Ø ${overallAvg} vs. Real-Call-Ø ${callAvg} – ${callAvg < overallAvg ? "Transfer ins echte Gespräch fehlt noch" : "Real-Calls übertreffen die Drills"}.`,
      });
    }

    return {
      totals: { attempts: totalAttempts, overallAvg, trendDelta },
      heatmap,
      trend,
      topImprovements: mergedTopImprovements,
      hints,
      calls: {
        count: calls.length,
        avg: callAvg,
        breakdown: callBreakdown,
      },
      scope: data.scope,
      days: data.days,
    };
  });

function avgField(
  calls: { analysis: { discovery_score?: number; objection_handling_score?: number; closing_score?: number } | null }[],
  field: "discovery_score" | "objection_handling_score" | "closing_score",
): number {
  const xs = calls.map(c => c.analysis?.[field]).filter((n): n is number => typeof n === "number");
  return xs.length ? Math.round(xs.reduce((s, n) => s + n, 0) / xs.length) : 0;
}

// ──────────────────────────────────────────────────────────────────────
// 5) Realtime-Sparring (Phase 3): Session anlegen, Ephemeral-Token, finalisieren, evaluieren
// ──────────────────────────────────────────────────────────────────────


const startSparringSchema = z.object({
  roleId: z.string().min(1).max(80),
  frameworkId: z.string().min(1).max(80),
  mode: z.enum(["sales", "role_swap"]).default("sales"),
  difficulty: z.number().int().min(1).max(5).default(3),
  scenario: z.string().max(1000).optional(),
  productName: z.string().max(120).optional(),
  companyContextUrl: z.string().url().max(500).optional(),
  companyContext: z.string().max(3500).optional(),
});

export const startSparringSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => startSparringSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const organizationId = await activeOrgId(supabase, userId);
    const role = getRole(data.roleId);
    const framework = getFramework(data.frameworkId);

    const { data: row, error } = await supabase
      .from("sparring_sessions")
      .insert({
        organization_id: organizationId,
        user_id: userId,
        role: role.id,
        framework: framework.id,
        mode: data.mode,
        difficulty: data.difficulty,
        scenario: data.scenario ?? null,
        status: "in_progress",
        started_at: new Date().toISOString(),
        company_context_url: data.companyContextUrl ?? null,
        company_context: data.companyContext ?? null,
        company_context_fetched_at: data.companyContext ? new Date().toISOString() : null,
      })
      .select("id")
      .single();
    if (error || !row) throw new Error(error?.message || "Konnte Session nicht anlegen");

    const instructions = buildSystemPrompt({
      role,
      framework,
      mode: data.mode as SparringMode,
      difficulty: data.difficulty,
      scenario: data.scenario,
      productName: data.productName,
      companyContext: data.companyContext,
    });

    return { sessionId: row.id as string, instructions };
  });

const realtimeTokenSchema = z.object({
  sessionId: z.string().uuid(),
});

export const createSparringRealtimeToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => realtimeTokenSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const openaiKey = process.env.OPENAI_API_KEY;
    if (!openaiKey) throw new Error("OPENAI_API_KEY fehlt");

    const { data: session, error } = await supabase
      .from("sparring_sessions")
      .select("id, user_id, role, framework, mode, difficulty, scenario, company_context")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (error || !session) throw new Error("Sparring-Session nicht gefunden");
    if (session.user_id !== userId) throw new Error("Keine Berechtigung");

    const role = getRole(session.role as string);
    const framework = getFramework(session.framework as string);
    const instructions = buildSystemPrompt({
      role,
      framework,
      mode: session.mode as SparringMode,
      difficulty: session.difficulty as number,
      scenario: (session.scenario as string | null) ?? undefined,
      companyContext: (session.company_context as string | null) ?? undefined,
    });

    const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        session: {
          type: "realtime",
          model: DEFAULT_REALTIME_MODEL,
          instructions,
          audio: {
            output: { voice: DEFAULT_VOICE },
          },
        },
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error("OpenAI realtime token error", res.status, txt);
      throw new Error(`Realtime-Token fehlgeschlagen (${res.status})`);
    }
    const json = (await res.json()) as { value?: string; expires_at?: number };
    if (!json.value) throw new Error("Kein Ephemeral-Token erhalten");

    return {
      clientSecret: json.value,
      expiresAt: json.expires_at ?? null,
      model: DEFAULT_REALTIME_MODEL,
    };
  });

const turnSchema = z.object({
  speaker: z.enum(["user", "ai"]),
  text: z.string().min(1).max(4000),
  at: z.number().int().nonnegative().optional(),
});

const finalizeSchema = z.object({
  sessionId: z.string().uuid(),
  transcript: z.array(turnSchema).max(500),
  durationSec: z.number().int().min(0).max(7200),
  voiceMetrics: z
    .object({
      wpm: z.number().nullable().optional(),
      fillerCount: z.number().int().nonnegative().optional(),
      fillerPerMinute: z.number().optional(),
      longestMonologueSec: z.number().optional(),
      talkRatioUser: z.number().min(0).max(1).optional(),
    })
    .optional(),
});

export const finalizeAndEvaluateSparring = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => finalizeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: session, error: sErr } = await supabase
      .from("sparring_sessions")
      .select("id, user_id, role, framework, mode, difficulty, scenario")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (sErr || !session) throw new Error("Session nicht gefunden");
    if (session.user_id !== userId) throw new Error("Keine Berechtigung");

    const role = getRole(session.role as string);
    const framework = getFramework(session.framework as string);

    const transcriptText = data.transcript
      .map((t) => `${t.speaker === "user" ? "VERKÄUFER" : "KUNDE"}: ${t.text}`)
      .join("\n")
      .slice(0, 14000);

    const evalPrompt = `Du bist Vertriebs-Coach. Bewerte ein Rollenspiel-Gespräch nach den 10 KPIs.
Rolle: ${role.label} (${role.short})
Framework: ${framework.label} – ${framework.steps.join(" → ")}
Modus: ${session.mode === "role_swap" ? "Rollentausch (User=Kunde)" : "Verkauf (User=Verkäufer)"}
Schwierigkeit: ${session.difficulty}/5

Transkript:
${transcriptText}`;

    const tool = {
      type: "function",
      function: {
        name: "submit_sparring_evaluation",
        description: "Strukturierte Sparring-Auswertung",
        parameters: {
          type: "object",
          properties: {
            scores: {
              type: "object",
              properties: {
                opening: { type: "integer", minimum: 0, maximum: 100 },
                discovery: { type: "integer", minimum: 0, maximum: 100 },
                value_articulation: { type: "integer", minimum: 0, maximum: 100 },
                objection_handling: { type: "integer", minimum: 0, maximum: 100 },
                price_handling: { type: "integer", minimum: 0, maximum: 100 },
                closing: { type: "integer", minimum: 0, maximum: 100 },
                confidence: { type: "integer", minimum: 0, maximum: 100 },
                energy: { type: "integer", minimum: 0, maximum: 100 },
                clarity: { type: "integer", minimum: 0, maximum: 100 },
                empathy: { type: "integer", minimum: 0, maximum: 100 },
              },
              required: [
                "opening", "discovery", "value_articulation", "objection_handling",
                "price_handling", "closing", "confidence", "energy", "clarity", "empathy",
              ],
            },
            overall_score: { type: "integer", minimum: 0, maximum: 100 },
            strengths: { type: "array", items: { type: "string" }, maxItems: 5 },
            improvements: { type: "array", items: { type: "string" }, maxItems: 5 },
            next_step: { type: "string" },
            summary: { type: "string" },
          },
          required: ["scores", "overall_score", "strengths", "improvements", "summary"],
        },
      },
    };

    let evaluation: any = null;
    let overallScore: number | null = null;

    if (data.transcript.length > 0) {
      const aiRes = await fetch(GATEWAY, {
        method: "POST",
        headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: SALES_PRINCIPLES_SHORT },
            { role: "user", content: evalPrompt },
          ],
          tools: [tool],
          tool_choice: { type: "function", function: { name: "submit_sparring_evaluation" } },
          temperature: 0.3,
        }),
      });
      if (aiRes.ok) {
        const j = await aiRes.json();
        const call = j?.choices?.[0]?.message?.tool_calls?.[0];
        const args = call?.function?.arguments;
        try {
          evaluation = typeof args === "string" ? JSON.parse(args) : args;
          overallScore = typeof evaluation?.overall_score === "number" ? evaluation.overall_score : null;
        } catch (e) {
          console.error("evaluation parse error", e);
        }
      } else {
        console.error("evaluation gateway error", aiRes.status, await aiRes.text().catch(() => ""));
      }
    }

    const { error: upErr } = await supabase
      .from("sparring_sessions")
      .update({
        transcript: data.transcript,
        duration_sec: data.durationSec,
        voice_metrics: data.voiceMetrics ?? null,
        evaluation,
        overall_score: overallScore,
        status: "completed",
        ended_at: new Date().toISOString(),
      })
      .eq("id", data.sessionId);
    if (upErr) console.error("sparring update error", upErr);

    return { evaluation, overallScore };
  });

const listSchema = z.object({
  scope: z.enum(["me", "org"]).default("me"),
  limit: z.number().int().min(1).max(50).default(20),
});

export const listSparringSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => listSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let q = supabase
      .from("sparring_sessions")
      .select("id, role, framework, mode, difficulty, overall_score, status, duration_sec, started_at, ended_at, user_id")
      .order("started_at", { ascending: false })
      .limit(data.limit);
    if (data.scope === "me") q = q.eq("user_id", userId);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return { sessions: rows ?? [] };
  });

export { ROLES as SPARRING_ROLES, FRAMEWORKS as SPARRING_FRAMEWORKS };


