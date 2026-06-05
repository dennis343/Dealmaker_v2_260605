// Server functions for Fonio.ai virtual agent integration (v3.1).
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requirePermission } from "@/integrations/supabase/permission-middleware";
import { getTrustedOrigin } from "@/lib/safe-origin.server";
import { auditLog } from "@/lib/audit.server";
import { z } from "zod";

const requireFonioAdmin = requirePermission("manage_system_settings");

function fonioWebhookUrl(orgId: string): string {
  return `${getTrustedOrigin()}/api/public/fonio/${orgId}/webhook`;
}

const FONIO_API_BASE = "https://api.fonio.ai/v3.1";

async function fonioFetch(path: string, init: RequestInit = {}) {
  const apiKey = process.env.FONIO_API_KEY;
  if (!apiKey) throw new Error("FONIO_API_KEY nicht konfiguriert");
  const res = await fetch(`${FONIO_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

async function getOrgContext(supabase: any, userId: string) {
  const { data: m } = await supabase.from("organization_members")
    .select("organization_id").eq("user_id", userId).maybeSingle();
  if (!m) throw new Error("Kein Org-Mitglied");
  return m.organization_id as string;
}

const SaveSchema = z.object({
  is_active: z.boolean().optional(),
  fonio_agent_id: z.string().max(200).optional().nullable(),
  phone_number: z.string().max(40).optional().nullable(),
  language: z.string().max(20).optional().nullable(),
  voice: z.string().max(80).optional().nullable(),
  use_outbound: z.boolean().optional(),
  use_inbound: z.boolean().optional(),
  use_voicemail: z.boolean().optional(),
  auto_trigger_on_new_lead: z.boolean().optional(),
  greeting_script: z.string().max(4000).optional().nullable(),
  qualification_questions: z.array(z.string().max(500)).max(20).optional(),
  voicemail_audio_url: z.string().url().max(500).optional().nullable(),
  voicemail_message: z.string().max(2000).optional().nullable(),
});

export const getFonioConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const orgId = await getOrgContext(supabase, userId);
    const { data } = await supabase.from("fonio_agent_configs")
      .select("*").eq("organization_id", orgId).maybeSingle();
    const webhook_url = fonioWebhookUrl(orgId);
    return { config: data, webhook_url, organization_id: orgId };
  });

export const saveFonioConfig = createServerFn({ method: "POST" })
  .middleware([requireFonioAdmin])
  .inputValidator((d: z.infer<typeof SaveSchema>) => SaveSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const orgId = await getOrgContext(supabase, userId);

    const { data: existing } = await supabase.from("fonio_agent_configs")
      .select("id").eq("organization_id", orgId).maybeSingle();
    if (existing) {
      const { error } = await supabase.from("fonio_agent_configs")
        .update(data as any).eq("id", existing.id);
      if (error) throw new Error(error.message);
      await auditLog({ organizationId: orgId, actorUserId: userId, action: "fonio.update", entityType: "fonio_agent_configs", entityId: existing.id, newValues: data as any });
    } else {
      const { error } = await supabase.from("fonio_agent_configs")
        .insert({ ...(data as any), organization_id: orgId });
      if (error) throw new Error(error.message);
      await auditLog({ organizationId: orgId, actorUserId: userId, action: "fonio.create", entityType: "fonio_agent_configs", entityId: orgId, newValues: data as any });
    }
    return { ok: true };
  });

export const testFonioConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const r = await fonioFetch("/agents", { method: "GET" });
    return {
      ok: r.ok,
      message: r.ok ? `Fonio erreichbar (${r.status})` : `Fonio antwortete mit ${r.status}`,
      agents: r.json,
    };
  });

const StartSchema = z.object({
  to_number: z.string().min(3).max(40),
  deal_id: z.string().uuid().optional().nullable(),
  contact_id: z.string().uuid().optional().nullable(),
});

export const startFonioCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof StartSchema>) => StartSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const orgId = await getOrgContext(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: cfg } = await supabaseAdmin.from("fonio_agent_configs")
      .select("*").eq("organization_id", orgId).maybeSingle();
    if (!cfg || !cfg.is_active) throw new Error("Fonio-Agent ist nicht aktiv");
    if (!cfg.use_outbound) throw new Error("Outbound-Calls sind deaktiviert");
    if (!cfg.fonio_agent_id) throw new Error("Kein Fonio-Agent konfiguriert");

    const to = data.to_number.replace(/[^\d+]/g, "");
    const r = await fonioFetch("/calls", {
      method: "POST",
      body: JSON.stringify({
        agent_id: cfg.fonio_agent_id,
        from: cfg.phone_number ?? undefined,
        to,
        language: cfg.language ?? "de-DE",
        webhook_url: fonioWebhookUrl(orgId),
        metadata: { deal_id: data.deal_id, contact_id: data.contact_id, initiated_by: userId },
      }),
    });

    const externalId = r.json?.id ?? r.json?.call_id ?? null;
    await supabaseAdmin.from("fonio_call_logs").insert({
      organization_id: orgId,
      external_call_id: externalId,
      direction: "outbound",
      status: r.ok ? "initiated" : "failed",
      to_number: to,
      from_number: cfg.phone_number,
      contact_id: data.contact_id ?? null,
      deal_id: data.deal_id ?? null,
      raw_payload: r.json,
    });

    if (!r.ok) throw new Error(`Fonio-Fehler ${r.status}: ${JSON.stringify(r.json)}`);
    return { ok: true, external_call_id: externalId };
  });

const VoicemailSchema = z.object({
  to_number: z.string().min(3).max(40),
  deal_id: z.string().uuid().optional().nullable(),
  contact_id: z.string().uuid().optional().nullable(),
});

export const dropVoicemail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof VoicemailSchema>) => VoicemailSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const orgId = await getOrgContext(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: cfg } = await supabaseAdmin.from("fonio_agent_configs")
      .select("*").eq("organization_id", orgId).maybeSingle();
    if (!cfg || !cfg.is_active) throw new Error("Fonio-Agent ist nicht aktiv");
    if (!cfg.use_voicemail) throw new Error("Voicemail ist deaktiviert");
    if (!cfg.fonio_agent_id) throw new Error("Kein Fonio-Agent konfiguriert");
    if (!cfg.voicemail_audio_url && !cfg.voicemail_message) {
      throw new Error("Keine Voicemail-Nachricht konfiguriert (Audio-URL oder Text in Fonio-Einstellungen).");
    }

    const to = data.to_number.replace(/[^\d+]/g, "");
    const r = await fonioFetch("/calls", {
      method: "POST",
      body: JSON.stringify({
        agent_id: cfg.fonio_agent_id,
        from: cfg.phone_number ?? undefined,
        to,
        language: cfg.language ?? "de-DE",
        voicemail_drop: true,
        audio_url: cfg.voicemail_audio_url ?? undefined,
        message: cfg.voicemail_message ?? undefined,
        webhook_url: fonioWebhookUrl(orgId),
        metadata: { deal_id: data.deal_id, contact_id: data.contact_id, initiated_by: userId, voicemail_drop: true },
      }),
    });

    const externalId = r.json?.id ?? r.json?.call_id ?? null;
    await supabaseAdmin.from("fonio_call_logs").insert({
      organization_id: orgId,
      external_call_id: externalId,
      direction: "outbound",
      status: r.ok ? "voicemail_drop" : "failed",
      to_number: to,
      from_number: cfg.phone_number,
      contact_id: data.contact_id ?? null,
      deal_id: data.deal_id ?? null,
      is_voicemail: true,
      raw_payload: r.json,
    });

    if (!r.ok) throw new Error(`Fonio-Fehler ${r.status}: ${JSON.stringify(r.json)}`);
    return { ok: true, external_call_id: externalId };
  });

export const listFonioCalls = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const orgId = await getOrgContext(supabase, userId);
    const { data } = await supabase.from("fonio_call_logs")
      .select("*").eq("organization_id", orgId)
      .order("created_at", { ascending: false }).limit(100);
    return { calls: data ?? [] };
  });
