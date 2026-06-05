import { createServerFn } from "@tanstack/react-start";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { encryptSecret } from "@/lib/mail-crypto.server";
import { loadAnalyticsKeys } from "@/lib/analytics-keys.server";
import { auditLog } from "@/lib/audit.server";

async function currentOrgId(userId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (!data) throw new Response("No org", { status: 403 });
  return data.organization_id as string;
}

async function isAdmin(userId: string, orgId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("organization_members")
    .select("roles!inner(name, permissions)")
    .eq("user_id", userId)
    .eq("organization_id", orgId)
    .maybeSingle();
  const role = (data as any)?.roles;
  if (!role) return false;
  const perms = (role.permissions ?? []) as string[];
  return role.name === "Super Admin" || perms.includes("all") || perms.includes("manage_organization");
}

// ─── API-Keys ────────────────────────────────────────────────────────

export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });
    const { data, error } = await supabaseAdmin
      .from("analytics_api_keys")
      .select("id, platform, key_name, key_value_encrypted, active, description, updated_at")
      .eq("organization_id", orgId)
      .order("platform")
      .order("key_name");
    if (error) throw new Response(error.message, { status: 500 });
    // Plaintext is NEVER returned. Only signal whether a value is set.
    const keys = (data ?? []).map((k: any) => ({
      id: k.id,
      platform: k.platform,
      key_name: k.key_name,
      key_value: k.key_value_encrypted ? "__set__" : null,
      active: k.active,
      description: k.description,
      updated_at: k.updated_at,
    }));
    return { keys, orgId };
  });

export const upsertApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    platform: z.enum(["facebook", "google_ads", "ga4", "linkedin", "webhook"]),
    key_name: z.string().min(1).max(64),
    key_value: z.string().max(2000).nullable(),
    active: z.boolean().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });
    const { error } = await supabaseAdmin.from("analytics_api_keys").upsert({
      organization_id: orgId,
      platform: data.platform,
      key_name: data.key_name,
      key_value_encrypted: data.key_value ? await encryptSecret(data.key_value) : null,
      active: data.active ?? true,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    } as never, { onConflict: "organization_id,platform,key_name" });
    if (error) throw new Response(error.message, { status: 500 });
    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: data.key_value ? "analytics_key.upsert" : "analytics_key.clear",
      entityType: "analytics_api_key",
      newValues: { platform: data.platform, key_name: data.key_name, active: data.active ?? true, has_value: !!data.key_value },
    });
    return { ok: true };
  });

export const rotateWebhookSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });
    // 32 Byte → 64 Hex-Zeichen. Robust auch ohne Web-Crypto.randomUUID.
    const newToken = `cam_${randomBytes(32).toString("hex")}`;
    if (!newToken || newToken.length < 16) {
      console.error("[rotateWebhookSecret] token generation failed");
      throw new Response("Token-Generierung fehlgeschlagen", { status: 500 });
    }
    const { error } = await supabaseAdmin.from("analytics_api_keys").upsert({
      organization_id: orgId,
      platform: "webhook",
      key_name: "secret_token",
      key_value_encrypted: await encryptSecret(newToken),
      active: true,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    } as never, { onConflict: "organization_id,platform,key_name" });
    if (error) {
      console.error("[rotateWebhookSecret] upsert failed:", error);
      throw new Response(`DB-Fehler: ${error.message}`, { status: 500 });
    }
    console.log("[rotateWebhookSecret] success, token length:", newToken.length, "org:", orgId);
    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: "analytics_webhook.rotate_secret",
      entityType: "analytics_api_key",
      newValues: { platform: "webhook", key_name: "secret_token" },
    });
    // Token wird nur EINMAL hier zurückgegeben – danach niemals wieder lesbar.
    return { ok: true as const, token: newToken };
  });

// ─── Demo-Daten ──────────────────────────────────────────────────────

export const getDemoDataStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });
    const [{ count: deals }, { count: contacts }, { count: spend }] = await Promise.all([
      supabaseAdmin.from("deals").select("id", { count: "exact", head: true })
        .eq("organization_id", orgId).like("title", "Demo Lead %"),
      supabaseAdmin.from("contacts").select("id", { count: "exact", head: true })
        .eq("organization_id", orgId).eq("first_name", "Demo").like("last_name", "Lead %"),
      supabaseAdmin.from("analytics_manual_spend").select("id", { count: "exact", head: true })
        .eq("organization_id", orgId).eq("notes", "Demo-Daten"),
    ]);
    return {
      deals: deals ?? 0,
      contacts: contacts ?? 0,
      spend: spend ?? 0,
      total: (deals ?? 0) + (contacts ?? 0) + (spend ?? 0),
    };
  });

export const cleanupDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });

    const { data: dealRows } = await supabaseAdmin.from("deals")
      .select("id").eq("organization_id", orgId).like("title", "Demo Lead %");
    const dealIds = (dealRows ?? []).map((r: any) => r.id);
    if (dealIds.length) await supabaseAdmin.from("deals").delete().in("id", dealIds);

    const { data: contactRows } = await supabaseAdmin.from("contacts")
      .select("id").eq("organization_id", orgId)
      .eq("first_name", "Demo").like("last_name", "Lead %");
    const contactIds = (contactRows ?? []).map((r: any) => r.id);
    if (contactIds.length) await supabaseAdmin.from("contacts").delete().in("id", contactIds);

    await supabaseAdmin.from("analytics_manual_spend").delete()
      .eq("organization_id", orgId).eq("notes", "Demo-Daten");

    await auditLog({
      organizationId: orgId,
      actorUserId: context.userId,
      action: "analytics.cleanup_demo_data",
      entityType: "analytics_demo",
      oldValues: { deals: dealIds.length, contacts: contactIds.length },
    });
    return { ok: true, deleted: { deals: dealIds.length, contacts: contactIds.length } };
  });

// ─── Webhook-Log ─────────────────────────────────────────────────────

export const listWebhookLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    limit: z.number().int().min(1).max(500).optional(),
    statusFilter: z.enum(["all", "success", "error"]).optional(),
  }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    let q = supabaseAdmin.from("analytics_webhook_log")
      .select("id, payload_type, deal_id, status, error_msg, raw_payload, unmapped_fields, note, received_at")
      .eq("organization_id", orgId)
      .order("received_at", { ascending: false })
      .limit(data.limit ?? 100);
    if (data.statusFilter && data.statusFilter !== "all") q = q.eq("status", data.statusFilter);
    const { data: rows, error } = await q;
    if (error) throw new Response(error.message, { status: 500 });
    return { entries: rows ?? [] };
  });

export const getWebhookCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    const { count: total } = await supabaseAdmin
      .from("analytics_webhook_log")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId);
    const { count: errors } = await supabaseAdmin
      .from("analytics_webhook_log")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("status", "error");
    const { data: latest } = await supabaseAdmin
      .from("analytics_webhook_log")
      .select("received_at")
      .eq("organization_id", orgId)
      .eq("status", "success")
      .order("received_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return { total: total ?? 0, errors: errors ?? 0, lastSuccess: latest?.received_at ?? null };
  });

// ─── Test-Event Facebook CAPI ────────────────────────────────────────

export const sendFacebookTestEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });
    const k = await loadAnalyticsKeys(orgId, "facebook");
    if (!k.pixel_id || !k.access_token) {
      return { ok: false, message: "Pixel ID oder Access Token fehlt." };
    }
    try {
      const res = await fetch(`https://graph.facebook.com/v19.0/${k.pixel_id}/events?access_token=${encodeURIComponent(k.access_token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: [{
            event_name: "Lead",
            event_time: Math.floor(Date.now() / 1000),
            event_source_url: "https://test.cam.local",
            action_source: "website",
            event_id: `test_${Date.now()}`,
            user_data: { client_user_agent: "CAM-CRM-Test" },
            custom_data: { currency: "EUR", value: 1, lead_score: 50 },
          }],
          ...(k.test_event_code ? { test_event_code: k.test_event_code } : {}),
        }),
      });
      const json: any = await res.json();
      if (!res.ok) return { ok: false, message: json?.error?.message ?? `HTTP ${res.status}` };
      return { ok: true, message: `OK – events_received: ${json.events_received ?? "?"}` };
    } catch (e: any) {
      return { ok: false, message: e?.message ?? String(e) };
    }
  });

// ─── Conversion-Queue Stats ──────────────────────────────────────────

export const getGoogleQueueStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    const counts: Record<string, number> = { pending: 0, uploaded: 0, error: 0 };
    for (const status of ["pending", "uploaded", "error"]) {
      const { count } = await supabaseAdmin
        .from("analytics_google_conversion_queue")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .eq("status", status);
      counts[status] = count ?? 0;
    }
    return counts;
  });

// ─── Overview KPIs ───────────────────────────────────────────────────

const Attribution = z.enum(["first", "last"]).default("last");

const RangeInput = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).default(30),
  attribution: Attribution,
});

function rangeStart(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function periodTokens(days: number): string[] {
  // Manual spend rows are keyed by month string "YYYY-MM"; collect months touched.
  const months = new Set<string>();
  const now = new Date();
  for (let i = 0; i <= days; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    months.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return [...months];
}

/**
 * Picks one touchpoint per deal based on attribution model.
 * - "first" → earliest occurred_at per deal
 * - "last"  → latest occurred_at per deal
 */
function pickTouchpointPerDeal<T extends { deal_id: string | null; occurred_at?: string | null }>(
  tps: T[],
  attribution: "first" | "last",
): Map<string, T> {
  const m = new Map<string, T>();
  for (const t of tps) {
    if (!t.deal_id) continue;
    const cur = m.get(t.deal_id);
    if (!cur) { m.set(t.deal_id, t); continue; }
    const a = t.occurred_at ?? "";
    const b = cur.occurred_at ?? "";
    const keepNew = attribution === "last" ? a > b : (b === "" || a < b);
    if (keepNew) m.set(t.deal_id, t);
  }
  return m;
}

export const getOverviewKpis = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RangeInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const since = rangeStart(data.days);
    const prevSince = rangeStart(data.days * 2);

    const { data: deals, error } = await supabaseAdmin
      .from("deals")
      .select("id, status, qualified, debt_amount, debt_range, person_type, lead_type, created_at, won_at, lost_at, appointment_count, calendly_event_start, lead_score")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .gte("created_at", prevSince);
    if (error) throw new Response(error.message, { status: 500 });

    const inRange = (t: string | null | undefined) => !!t && t >= since;
    const inPrev = (t: string | null | undefined) => !!t && t >= prevSince && t < since;

    const cur = (deals ?? []).filter(d => inRange(d.created_at));
    const prev = (deals ?? []).filter(d => inPrev(d.created_at));

    const sumNum = (arr: any[], key: string) =>
      arr.reduce((a, x) => a + Number(x[key] ?? 0), 0);

    const won = (deals ?? []).filter(d => inRange(d.won_at as any));
    const wonPrev = (deals ?? []).filter(d => inPrev(d.won_at as any));

    // Touchpoints — channel breakdown (attribution-aware)
    const { data: tps } = await supabaseAdmin
      .from("analytics_lead_touchpoints")
      .select("deal_id, utm_source, utm_medium, utm_campaign, utm_term, utm_content, occurred_at, device_type")
      .eq("organization_id", orgId)
      .gte("occurred_at", since);

    const tpByDeal = pickTouchpointPerDeal((tps ?? []) as any[], data.attribution);
    const channelMap = new Map<string, { source: string; leads: Set<string> }>();
    for (const [dealId, t] of tpByDeal) {
      const src = (t as any).utm_source ?? "(direct)";
      if (!channelMap.has(src)) channelMap.set(src, { source: src, leads: new Set() });
      channelMap.get(src)!.leads.add(dealId);
    }
    const channels = [...channelMap.values()]
      .map(c => ({ source: c.source, leads: c.leads.size }))
      .sort((a, b) => b.leads - a.leads)
      .slice(0, 8);

    // Spend (current period months)
    const months = periodTokens(data.days);
    const { data: spendRows } = await supabaseAdmin
      .from("analytics_manual_spend")
      .select("spend_eur, utm_source, period")
      .eq("organization_id", orgId)
      .in("period", months);
    const spend = (spendRows ?? []).reduce((a, r: any) => a + Number(r.spend_eur ?? 0), 0);

    // Daily timeline of leads
    const dayMap = new Map<string, number>();
    for (let i = data.days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = d.toISOString().slice(0, 10);
      dayMap.set(k, 0);
    }
    cur.forEach(d => {
      const k = (d.created_at as string).slice(0, 10);
      if (dayMap.has(k)) dayMap.set(k, (dayMap.get(k) ?? 0) + 1);
    });
    const timeline = [...dayMap.entries()].map(([date, leads]) => ({ date, leads }));

    // Debt-range segmentation
    const debtSeg = new Map<string, number>();
    cur.forEach(d => {
      const k = (d.debt_range as string) ?? "unbekannt";
      debtSeg.set(k, (debtSeg.get(k) ?? 0) + 1);
    });
    const debtSegments = [...debtSeg.entries()]
      .map(([range, count]) => ({ range, count }))
      .sort((a, b) => b.count - a.count);

    // Keywords / Search-Terms aus utm_term + utm_campaign + utm_content (leichte Token-Stats)
    const stop = new Set(["", "(direct)", "n/a", "none", "null", "undefined", "and", "or", "the", "und", "oder", "der", "die", "das"]);
    const kwMap = new Map<string, number>();
    for (const t of (tps ?? [])) {
      const raw = [t.utm_term, t.utm_campaign, t.utm_content].filter(Boolean).join(" ").toString().toLowerCase();
      if (!raw) continue;
      const tokens = raw.split(/[^\p{L}\p{N}_]+/u).filter(w => w.length >= 3 && !stop.has(w));
      for (const w of tokens) kwMap.set(w, (kwMap.get(w) ?? 0) + 1);
    }
    const keywords = [...kwMap.entries()]
      .map(([term, count]) => ({ term, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 50);

    // Stunden-Heatmap (7 Wochentage × 24 Stunden) auf Lead-Erstellung
    const hourHeatmap: { dow: number; hour: number; count: number }[] = [];
    const hMap = new Map<string, number>();
    for (const d of cur) {
      const dt = new Date(d.created_at as string);
      const dow = dt.getDay(); // 0=Sonntag
      const hour = dt.getHours();
      const k = `${dow}-${hour}`;
      hMap.set(k, (hMap.get(k) ?? 0) + 1);
    }
    for (let dow = 0; dow < 7; dow++) {
      for (let hour = 0; hour < 24; hour++) {
        hourHeatmap.push({ dow, hour, count: hMap.get(`${dow}-${hour}`) ?? 0 });
      }
    }

    // Score-Histogramm in Bins 0-9, 10-19, …, 90-100
    const scoreBins = Array.from({ length: 10 }, (_, i) => ({
      bin: `${i * 10}-${i === 9 ? 100 : i * 10 + 9}`,
      from: i * 10,
      to: i === 9 ? 100 : i * 10 + 9,
      count: 0,
    }));
    let scored = 0;
    for (const d of cur) {
      const s = (d as any).lead_score;
      if (s == null || isNaN(Number(s))) continue;
      const idx = Math.min(9, Math.max(0, Math.floor(Number(s) / 10)));
      scoreBins[idx].count += 1;
      scored += 1;
    }

    // Country breakdown (deals.debt_country)
    const cMap = new Map<string, number>();
    for (const d of cur) {
      const k = ((d as any).debt_country ?? "").toString().trim() || "unbekannt";
      cMap.set(k, (cMap.get(k) ?? 0) + 1);
    }
    const countries = [...cMap.entries()]
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Device breakdown (touchpoints.device_type) – Lead-Count je deal
    const devSet = new Map<string, Set<string>>();
    for (const [dealId, t] of tpByDeal) {
      const dt = ((t as any).device_type ?? "unknown") as string;
      if (!devSet.has(dt)) devSet.set(dt, new Set());
      devSet.get(dt)!.add(dealId);
    }
    const devices = [...devSet.entries()]
      .map(([device, set]) => ({ device, count: set.size }))
      .sort((a, b) => b.count - a.count);

    const leads = cur.length;
    const leadsPrev = prev.length;
    const qualified = cur.filter(d => d.qualified).length;
    const qualifiedPrev = prev.filter(d => d.qualified).length;
    const appts = cur.filter(d => (d.appointment_count ?? 0) > 0 || !!d.calendly_event_start).length;
    const apptsPrev = prev.filter(d => (d.appointment_count ?? 0) > 0 || !!d.calendly_event_start).length;
    const wonValue = sumNum(won, "debt_amount");

    const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);

    return {
      range: data.days,
      kpis: {
        leads: { value: leads, prev: leadsPrev, deltaPct: pct(leads, leadsPrev) },
        qualified: { value: qualified, prev: qualifiedPrev, deltaPct: pct(qualified, qualifiedPrev) },
        appointments: { value: appts, prev: apptsPrev, deltaPct: pct(appts, apptsPrev) },
        won: { value: won.length, prev: wonPrev.length, deltaPct: pct(won.length, wonPrev.length) },
        wonValueEur: wonValue,
        spendEur: spend,
        cpl: leads > 0 ? Math.round((spend / leads) * 100) / 100 : null,
        cpq: qualified > 0 ? Math.round((spend / qualified) * 100) / 100 : null,
        cpw: won.length > 0 ? Math.round((spend / won.length) * 100) / 100 : null,
        convLeadToQual: leads > 0 ? Math.round((qualified / leads) * 1000) / 10 : null,
        convQualToAppt: qualified > 0 ? Math.round((appts / qualified) * 1000) / 10 : null,
        convApptToWon: appts > 0 ? Math.round((won.length / appts) * 1000) / 10 : null,
      },
      channels,
      timeline,
      debtSegments,
      keywords,
      hourHeatmap,
      scoreHistogram: { bins: scoreBins, scoredLeads: scored, totalLeads: leads },
      countries,
      devices,
    };
  });

// ─── Funnel ──────────────────────────────────────────────────────────

export const getFunnel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RangeInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const since = rangeStart(data.days);

    const { data: deals, error } = await supabaseAdmin
      .from("deals")
      .select("id, status, qualified, created_at, won_at, lost_at, appointment_count, calendly_event_start")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .gte("created_at", since);
    if (error) throw new Response(error.message, { status: 500 });

    // Touchpoints to break funnel by source (attribution-aware)
    const dealIds = (deals ?? []).map(d => d.id);
    let tps: any[] = [];
    if (dealIds.length > 0) {
      const { data } = await supabaseAdmin
        .from("analytics_lead_touchpoints")
        .select("deal_id, utm_source, occurred_at")
        .in("deal_id", dealIds);
      tps = data ?? [];
    }
    const tpByDeal = pickTouchpointPerDeal(tps, data.attribution);
    const sourceByDeal = new Map<string, string>();
    for (const [dealId, t] of tpByDeal) sourceByDeal.set(dealId, (t as any).utm_source ?? "(direct)");

    const total = (deals ?? []).length;
    const qualified = (deals ?? []).filter(d => d.qualified).length;
    const appts = (deals ?? []).filter(d => (d.appointment_count ?? 0) > 0 || !!d.calendly_event_start).length;
    const won = (deals ?? []).filter(d => !!d.won_at).length;
    const lost = (deals ?? []).filter(d => !!d.lost_at).length;

    const stages = [
      { key: "leads", label: "Leads", count: total },
      { key: "qualified", label: "Qualifiziert", count: qualified, drop: total - qualified },
      { key: "appointments", label: "Termine", count: appts, drop: qualified - appts },
      { key: "won", label: "Gewonnen", count: won, drop: appts - won },
    ];

    // Per-source funnel
    const bySource = new Map<string, { leads: number; qualified: number; appts: number; won: number; lost: number }>();
    (deals ?? []).forEach(d => {
      const src = sourceByDeal.get(d.id) ?? "(direct)";
      const row = bySource.get(src) ?? { leads: 0, qualified: 0, appts: 0, won: 0, lost: 0 };
      row.leads += 1;
      if (d.qualified) row.qualified += 1;
      if ((d.appointment_count ?? 0) > 0 || !!d.calendly_event_start) row.appts += 1;
      if (d.won_at) row.won += 1;
      if (d.lost_at) row.lost += 1;
      bySource.set(src, row);
    });
    const sourceRows = [...bySource.entries()]
      .map(([source, r]) => ({ source, ...r }))
      .sort((a, b) => b.leads - a.leads);

    return {
      range: data.days,
      stages,
      lost,
      sourceRows,
    };
  });

// ─── Campaign drilldown ──────────────────────────────────────────────

const DrillInput = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).default(30),
  attribution: Attribution,
  source: z.string().optional(),
  campaign: z.string().optional(),
});

export const getCampaignDrill = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => DrillInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const since = rangeStart(data.days);

    let q = supabaseAdmin
      .from("analytics_lead_touchpoints")
      .select("deal_id, utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_creative_format, occurred_at")
      .eq("organization_id", orgId)
      .gte("occurred_at", since);
    if (data.source) q = q.eq("utm_source", data.source);
    if (data.campaign) q = q.eq("utm_campaign", data.campaign);
    const { data: tps, error } = await q;
    if (error) throw new Response(error.message, { status: 500 });

    const dealIds = [...new Set((tps ?? []).map((t: any) => t.deal_id).filter(Boolean))] as string[];
    let dealsById = new Map<string, any>();
    if (dealIds.length > 0) {
      const { data: deals } = await supabaseAdmin
        .from("deals")
        .select("id, qualified, won_at, lost_at, appointment_count, calendly_event_start")
        .in("id", dealIds);
      (deals ?? []).forEach((d: any) => dealsById.set(d.id, d));
    }

    // Spend per source/campaign for current months
    const months = periodTokens(data.days);
    let spendQ = supabaseAdmin
      .from("analytics_manual_spend")
      .select("spend_eur, utm_source, utm_campaign, period")
      .eq("organization_id", orgId)
      .in("period", months);
    if (data.source) spendQ = spendQ.eq("utm_source", data.source);
    if (data.campaign) spendQ = spendQ.eq("utm_campaign", data.campaign);
    const { data: spendRows } = await spendQ;
    const spendByKey = new Map<string, number>();
    (spendRows ?? []).forEach((r: any) => {
      // Aggregate per next-level key depending on drilldown
      const k = data.campaign
        ? (r.utm_campaign ?? "(none)") // already at deepest level — single bucket
        : data.source
          ? (r.utm_campaign ?? "(none)")
          : (r.utm_source ?? "(direct)");
      spendByKey.set(k, (spendByKey.get(k) ?? 0) + Number(r.spend_eur ?? 0));
    });

    // Bucket key for grouping
    const groupKey = (t: any): string => {
      if (!data.source) return t.utm_source ?? "(direct)";
      if (!data.campaign) return t.utm_campaign ?? "(none)";
      return t.utm_content ?? t.utm_creative_format ?? t.utm_term ?? "(none)";
    };
    const level: "source" | "campaign" | "content" =
      !data.source ? "source" : !data.campaign ? "campaign" : "content";

    const tpByDeal = pickTouchpointPerDeal((tps ?? []) as any[], data.attribution);
    const buckets = new Map<string, { key: string; deals: Set<string> }>();
    for (const [dealId, t] of tpByDeal) {
      const k = groupKey(t);
      if (!buckets.has(k)) buckets.set(k, { key: k, deals: new Set() });
      buckets.get(k)!.deals.add(dealId);
    }

    const rows = [...buckets.values()].map(b => {
      const dealList = [...b.deals].map(id => dealsById.get(id)).filter(Boolean);
      const leads = dealList.length;
      const qualified = dealList.filter(d => d.qualified).length;
      const appts = dealList.filter(d => (d.appointment_count ?? 0) > 0 || !!d.calendly_event_start).length;
      const won = dealList.filter(d => !!d.won_at).length;
      const spend = spendByKey.get(b.key) ?? 0;
      return {
        key: b.key,
        leads, qualified, appts, won,
        spendEur: spend,
        cpl: leads > 0 ? Math.round((spend / leads) * 100) / 100 : null,
        cpw: won > 0 ? Math.round((spend / won) * 100) / 100 : null,
        convLW: leads > 0 ? Math.round((won / leads) * 1000) / 10 : null,
      };
    }).sort((a, b) => b.leads - a.leads);

    const totalSpendInScope = (spendRows ?? []).reduce((a, r: any) => a + Number(r.spend_eur ?? 0), 0);

    return { level, source: data.source ?? null, campaign: data.campaign ?? null, rows, totalSpendInScope };
  });

// ─── Matrix (Schulden × Quelle, plus Device) ─────────────────────────

const MatrixInput = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).default(30),
  attribution: Attribution,
  rowDim: z.enum(["debt_range", "person_type", "lead_type"]).default("debt_range"),
  colDim: z.enum(["utm_source", "device_type", "utm_medium"]).default("utm_source"),
  metric: z.enum(["leads", "qualified", "won", "convLW"]).default("leads"),
});

export const getMatrix = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => MatrixInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const since = rangeStart(data.days);

    const { data: deals, error } = await supabaseAdmin
      .from("deals")
      .select("id, qualified, won_at, debt_range, person_type, lead_type, created_at")
      .eq("organization_id", orgId)
      .is("deleted_at", null)
      .gte("created_at", since);
    if (error) throw new Response(error.message, { status: 500 });

    const dealRow = new Map<string, any>();
    (deals ?? []).forEach(d => dealRow.set(d.id, d));

    const dealIds = (deals ?? []).map(d => d.id);
    let tps: any[] = [];
    if (dealIds.length > 0) {
      const { data } = await supabaseAdmin
        .from("analytics_lead_touchpoints")
        .select("deal_id, utm_source, utm_medium, device_type, occurred_at")
        .in("deal_id", dealIds);
      tps = data ?? [];
    }
    const tpByDeal = pickTouchpointPerDeal(tps, data.attribution);
    const colByDeal = new Map<string, string>();
    for (const [dealId, t] of tpByDeal) {
      const v = (t as any)[data.colDim] ?? (data.colDim === "utm_source" ? "(direct)" : "(unbekannt)");
      colByDeal.set(dealId, v);
    }

    type Cell = { leads: number; qualified: number; won: number };
    const matrix = new Map<string, Map<string, Cell>>();
    const rowSet = new Set<string>();
    const colSet = new Set<string>();

    (deals ?? []).forEach(d => {
      const rowKey = ((d as any)[data.rowDim] ?? "(unbekannt)") as string;
      const colKey = colByDeal.get(d.id) ?? (data.colDim === "utm_source" ? "(direct)" : "(unbekannt)");
      rowSet.add(rowKey);
      colSet.add(colKey);
      if (!matrix.has(rowKey)) matrix.set(rowKey, new Map());
      const row = matrix.get(rowKey)!;
      const cell = row.get(colKey) ?? { leads: 0, qualified: 0, won: 0 };
      cell.leads += 1;
      if (d.qualified) cell.qualified += 1;
      if (d.won_at) cell.won += 1;
      row.set(colKey, cell);
    });

    const rows = [...rowSet].sort();
    const cols = [...colSet].sort((a, b) => {
      const ta = [...matrix.values()].reduce((s, r) => s + (r.get(a)?.leads ?? 0), 0);
      const tb = [...matrix.values()].reduce((s, r) => s + (r.get(b)?.leads ?? 0), 0);
      return tb - ta;
    }).slice(0, 12);

    const valueOf = (c: Cell | undefined): number | null => {
      if (!c) return null;
      if (data.metric === "leads") return c.leads;
      if (data.metric === "qualified") return c.qualified;
      if (data.metric === "won") return c.won;
      return c.leads > 0 ? Math.round((c.won / c.leads) * 1000) / 10 : null;
    };

    let max = 0;
    const cells = rows.map(r => ({
      row: r,
      values: cols.map(c => {
        const cell = matrix.get(r)?.get(c);
        const v = valueOf(cell);
        if (v != null && v > max) max = v;
        return { col: c, value: v, raw: cell ?? null };
      }),
    }));

    return {
      rowDim: data.rowDim, colDim: data.colDim, metric: data.metric,
      rows, cols, cells, max,
    };
  });

// ─── Manual Spend CRUD ───────────────────────────────────────────────

export const listSpend = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    months: z.number().int().min(1).max(36).optional(),
  }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const months = data.months ?? 12;
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - months);
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}`;
    const { data: rows, error } = await supabaseAdmin
      .from("analytics_manual_spend")
      .select("id, period, utm_source, utm_campaign, spend_eur, notes, updated_at")
      .eq("organization_id", orgId)
      .gte("period", cutoffStr)
      .order("period", { ascending: false })
      .order("utm_source");
    if (error) throw new Response(error.message, { status: 500 });
    return { rows: rows ?? [], orgId };
  });

export const upsertSpend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid().optional(),
    period: z.string().regex(/^\d{4}-\d{2}$/),
    utm_source: z.string().min(1).max(255),
    utm_campaign: z.string().max(255).nullable().optional(),
    spend_eur: z.number().min(0).max(10_000_000),
    notes: z.string().max(2000).nullable().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });
    if (data.id) {
      const { error } = await supabaseAdmin.from("analytics_manual_spend").update({
        period: data.period,
        utm_source: data.utm_source,
        utm_campaign: data.utm_campaign ?? null,
        spend_eur: data.spend_eur,
        notes: data.notes ?? null,
      }).eq("id", data.id).eq("organization_id", orgId);
      if (error) throw new Response(error.message, { status: 500 });
    } else {
      const { error } = await supabaseAdmin.from("analytics_manual_spend").insert({
        organization_id: orgId,
        period: data.period,
        utm_source: data.utm_source,
        utm_campaign: data.utm_campaign ?? null,
        spend_eur: data.spend_eur,
        notes: data.notes ?? null,
        created_by: context.userId,
      });
      if (error) throw new Response(error.message, { status: 500 });
    }
    return { ok: true };
  });

export const deleteSpend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });
    const { error } = await supabaseAdmin
      .from("analytics_manual_spend")
      .delete()
      .eq("id", data.id)
      .eq("organization_id", orgId);
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });

// ─── Bulk Spend Import (Scale-Tier) ──────────────────────────────────

export const bulkImportSpend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    rows: z.array(z.object({
      period: z.string().regex(/^\d{4}-\d{2}$/),
      utm_source: z.string().min(1).max(255),
      utm_campaign: z.string().max(255).nullable().optional(),
      spend_eur: z.number().min(0).max(10_000_000),
      notes: z.string().max(2000).nullable().optional(),
    })).min(1).max(2000),
    mode: z.enum(["upsert", "replace_period"]).default("upsert"),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) throw new Response("Forbidden", { status: 403 });

    // Scale-Tier-Gating
    const { data: addon } = await supabaseAdmin
      .from("organization_addons")
      .select("tier, status")
      .eq("organization_id", orgId)
      .eq("addon_key", "marketing_analytics")
      .eq("status", "active")
      .maybeSingle();
    if (!addon || addon.tier !== "voll") {
      throw new Response("Bulk-Import nur im Add-on-Paket Voll verfügbar.", { status: 403 });
    }

    let inserted = 0, updated = 0, deleted = 0;

    if (data.mode === "replace_period") {
      const periods = [...new Set(data.rows.map(r => r.period))];
      const { count } = await supabaseAdmin
        .from("analytics_manual_spend")
        .delete({ count: "exact" })
        .eq("organization_id", orgId)
        .in("period", periods);
      deleted = count ?? 0;
    }

    // Map existing rows for upsert by (period, utm_source, utm_campaign||'')
    const keys = data.rows.map(r => `${r.period}|${r.utm_source}|${r.utm_campaign ?? ""}`);
    const { data: existing } = await supabaseAdmin
      .from("analytics_manual_spend")
      .select("id, period, utm_source, utm_campaign")
      .eq("organization_id", orgId)
      .in("period", [...new Set(data.rows.map(r => r.period))]);
    const idxByKey = new Map<string, string>();
    for (const r of existing ?? []) {
      idxByKey.set(`${r.period}|${r.utm_source}|${r.utm_campaign ?? ""}`, r.id);
    }

    for (let i = 0; i < data.rows.length; i++) {
      const r = data.rows[i];
      const id = idxByKey.get(keys[i]);
      if (id) {
        const { error } = await supabaseAdmin.from("analytics_manual_spend").update({
          spend_eur: r.spend_eur,
          notes: r.notes ?? null,
        }).eq("id", id).eq("organization_id", orgId);
        if (error) throw new Response(error.message, { status: 500 });
        updated++;
      } else {
        const { error } = await supabaseAdmin.from("analytics_manual_spend").insert({
          organization_id: orgId,
          period: r.period,
          utm_source: r.utm_source,
          utm_campaign: r.utm_campaign ?? null,
          spend_eur: r.spend_eur,
          notes: r.notes ?? null,
          created_by: context.userId,
        });
        if (error) throw new Response(error.message, { status: 500 });
        inserted++;
      }
    }

    return { ok: true, inserted, updated, deleted, total: data.rows.length };
  });

// ─── CPA per source (current month aggregation) ──────────────────────

export const getSpendCpa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RangeInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const since = rangeStart(data.days);
    const months = periodTokens(data.days);

    const { data: spendRows } = await supabaseAdmin
      .from("analytics_manual_spend")
      .select("spend_eur, utm_source, utm_campaign, period")
      .eq("organization_id", orgId)
      .in("period", months);

    const { data: tps } = await supabaseAdmin
      .from("analytics_lead_touchpoints")
      .select("deal_id, utm_source, occurred_at")
      .eq("organization_id", orgId)
      .gte("occurred_at", since);

    const dealIds = [...new Set((tps ?? []).map((t: any) => t.deal_id).filter(Boolean))] as string[];
    let dealsById = new Map<string, any>();
    if (dealIds.length > 0) {
      const { data: deals } = await supabaseAdmin
        .from("deals")
        .select("id, qualified, won_at")
        .in("id", dealIds);
      (deals ?? []).forEach((d: any) => dealsById.set(d.id, d));
    }

    const tpByDeal = pickTouchpointPerDeal((tps ?? []) as any[], data.attribution);
    const bySource = new Map<string, { source: string; leads: Set<string>; qualified: Set<string>; won: Set<string>; spend: number }>();
    for (const [dealId, t] of tpByDeal) {
      const s = (t as any).utm_source ?? "(direct)";
      const row = bySource.get(s) ?? { source: s, leads: new Set(), qualified: new Set(), won: new Set(), spend: 0 };
      row.leads.add(dealId);
      const d = dealsById.get(dealId);
      if (d?.qualified) row.qualified.add(dealId);
      if (d?.won_at) row.won.add(dealId);
      bySource.set(s, row);
    }
    (spendRows ?? []).forEach((r: any) => {
      const s = r.utm_source ?? "(direct)";
      const row = bySource.get(s) ?? { source: s, leads: new Set(), qualified: new Set(), won: new Set(), spend: 0 };
      row.spend += Number(r.spend_eur ?? 0);
      bySource.set(s, row);
    });

    const rows = [...bySource.values()].map(r => {
      const leads = r.leads.size, qual = r.qualified.size, won = r.won.size;
      return {
        source: r.source,
        spendEur: Math.round(r.spend * 100) / 100,
        leads, qualified: qual, won,
        cpl: leads > 0 ? Math.round((r.spend / leads) * 100) / 100 : null,
        cpq: qual > 0 ? Math.round((r.spend / qual) * 100) / 100 : null,
        cpw: won > 0 ? Math.round((r.spend / won) * 100) / 100 : null,
      };
    }).sort((a, b) => b.spendEur - a.spendEur);

    const totalSpend = rows.reduce((a, r) => a + r.spendEur, 0);
    return { rows, totalSpend, range: data.days };
  });

// ─── Multi-Modell-Attribution (First, Last, Linear, Time-Decay) ─────────

const AttributionModel = z.enum(["first", "last", "linear", "time_decay"]);

export const getAttributionBreakdown = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    days: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).default(30),
    model: AttributionModel.default("last"),
    dimension: z.enum(["source", "campaign"]).default("source"),
  }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const since = rangeStart(data.days);

    // Won deals in range carry value; otherwise count = 1.
    const { data: deals } = await supabaseAdmin
      .from("deals")
      .select("id, debt_amount, status, won_at, created_at")
      .eq("organization_id", orgId)
      .gte("created_at", since)
      .limit(20000);
    const dealMap = new Map<string, { value: number; isWon: boolean }>();
    for (const d of (deals ?? []) as Array<{ id: string; debt_amount: number | null; status: string | null; won_at: string | null }>) {
      const won = d.status === "won" || !!d.won_at;
      dealMap.set(d.id, {
        value: won ? Number(d.debt_amount ?? 0) : 0,
        isWon: won,
      });
    }
    if (dealMap.size === 0) {
      return { rows: [], totalConversions: 0, totalValue: 0, model: data.model, dimension: data.dimension };
    }

    const dealIds = Array.from(dealMap.keys());
    const { data: tps } = await supabaseAdmin
      .from("analytics_lead_touchpoints")
      .select("deal_id, utm_source, utm_campaign, occurred_at")
      .in("deal_id", dealIds)
      .order("occurred_at", { ascending: true })
      .limit(50000);

    const byDeal = new Map<string, { source: string; campaign: string; t: number }[]>();
    for (const t of tps ?? []) {
      if (!t.deal_id) continue;
      const arr = byDeal.get(t.deal_id) ?? [];
      arr.push({
        source: (t.utm_source ?? "(direct)").toLowerCase(),
        campaign: t.utm_campaign ?? "(none)",
        t: new Date(t.occurred_at ?? Date.now()).getTime(),
      });
      byDeal.set(t.deal_id, arr);
    }

    const agg = new Map<string, { conversions: number; value: number }>();
    const HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000; // 7-day half-life for time-decay

    for (const [dealId, info] of dealMap) {
      const path = byDeal.get(dealId);
      if (!path || path.length === 0) continue;
      const dimKey = (p: typeof path[number]) => data.dimension === "source" ? p.source : p.campaign;

      let weights: number[] = [];
      if (data.model === "first") {
        weights = path.map((_, i) => i === 0 ? 1 : 0);
      } else if (data.model === "last") {
        weights = path.map((_, i) => i === path.length - 1 ? 1 : 0);
      } else if (data.model === "linear") {
        const w = 1 / path.length;
        weights = path.map(() => w);
      } else {
        // time_decay: most recent gets highest, exponential half-life
        const tMax = path[path.length - 1].t;
        const raw = path.map((p) => Math.pow(0.5, (tMax - p.t) / HALF_LIFE_MS));
        const sum = raw.reduce((a, b) => a + b, 0) || 1;
        weights = raw.map((r) => r / sum);
      }

      for (let i = 0; i < path.length; i++) {
        const k = dimKey(path[i]);
        const cur = agg.get(k) ?? { conversions: 0, value: 0 };
        cur.conversions += weights[i];
        cur.value += weights[i] * info.value;
        agg.set(k, cur);
      }
    }

    const rows = [...agg.entries()].map(([key, v]) => ({
      key,
      conversions: Math.round(v.conversions * 100) / 100,
      value: Math.round(v.value * 100) / 100,
    })).sort((a, b) => b.conversions - a.conversions);

    return {
      rows,
      totalConversions: Math.round(rows.reduce((a, r) => a + r.conversions, 0) * 100) / 100,
      totalValue: Math.round(rows.reduce((a, r) => a + r.value, 0) * 100) / 100,
      model: data.model,
      dimension: data.dimension,
    };
  });

// ─── Self-Service Add-on Aktivierung ────────────────────────────────────

export const activateMarketingAnalyticsAddon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tier: z.enum(["basis", "erweitert", "voll"]),
    confirm: z.literal(true),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    if (!(await isAdmin(context.userId, orgId))) {
      throw new Response("Forbidden — only org admins may activate add-ons", { status: 403 });
    }
    const defaults = {
      basis: { source_limit: 1, retention_days: 30, flat_price_eur: 150, per_user_overage_eur: 30 },
      erweitert: { source_limit: 3, retention_days: 90, flat_price_eur: 300, per_user_overage_eur: 60 },
      voll: { source_limit: 99, retention_days: 365, flat_price_eur: 500, per_user_overage_eur: 100 },
    }[data.tier];

    const now = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("organization_addons")
      .upsert({
        organization_id: orgId,
        addon_key: "marketing_analytics",
        tier: data.tier,
        status: "active",
        monthly_surcharge_pct: 0,
        flat_price_eur: defaults.flat_price_eur,
        per_user_overage_eur: defaults.per_user_overage_eur,
        included_seats: 5,
        source_limit: defaults.source_limit,
        retention_days: defaults.retention_days,
        requested_by: context.userId,
        requested_at: now,
        activated_at: now,
        cancelled_at: null,
      }, { onConflict: "organization_id,addon_key" });
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true, tier: data.tier, activated_at: now };
  });

// ─── Marketing Alerts (für UI) ──────────────────────────────────────────

export const listOpenAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const orgId = await currentOrgId(context.userId);
    const { data } = await supabaseAdmin
      .from("analytics_alerts")
      .select("id, kind, severity, message, payload, created_at")
      .eq("organization_id", orgId)
      .is("resolved_at", null)
      .order("created_at", { ascending: false })
      .limit(50);
    return { alerts: data ?? [] };
  });

export const resolveAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const orgId = await currentOrgId(context.userId);
    const { error } = await supabaseAdmin
      .from("analytics_alerts")
      .update({ resolved_at: new Date().toISOString(), resolved_by: context.userId })
      .eq("id", data.id)
      .eq("organization_id", orgId);
    if (error) throw new Response(error.message, { status: 500 });
    return { ok: true };
  });
