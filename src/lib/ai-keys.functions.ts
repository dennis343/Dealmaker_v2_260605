// Manage AI provider API keys (org and personal).
// Server fn — uses encrypt_api_key/decrypt_api_key SQL functions with the
// API_KEY_ENCRYPTION_KEY secret. Org-level mgmt requires manage_system_settings;
// personal keys are self-managed by the authenticated user.
//
// MULTI-TENANT SAFETY: every org-scoped operation REQUIRES `organizationId`
// in the input and verifies membership + permission via assertOrgPermission.
// We never fall back to "first org found".
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertOrgPermission, assertOrgMembership } from "@/lib/org-context.server";
import { auditLog } from "@/lib/audit.server";

const Provider = z.enum(["openai", "anthropic", "mistral"]);
const ADMIN_PERM = "manage_system_settings";

function mask(key: string): string {
  if (key.length <= 8) return "••••";
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

async function encrypt(plain: string): Promise<string> {
  const { data, error } = await supabaseAdmin.rpc("encrypt_api_key", {
    plain_key: plain,
    encryption_key: process.env.API_KEY_ENCRYPTION_KEY!,
  });
  if (error || !data) throw new Error(`encrypt failed: ${error?.message ?? "no data"}`);
  return data as string;
}

// ─── ORG KEYS ────────────────────────────────────────────────
export const listOrgApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: rows, error } = await supabaseAdmin
      .from("org_api_keys")
      .select("id, provider, key_masked, is_valid, last_checked, last_used_at, set_at")
      .eq("organization_id", data.organizationId);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const setOrgApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    provider: Provider,
    apiKey: z.string().min(10).max(500),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const enc = await encrypt(data.apiKey);
    const { error } = await supabaseAdmin
      .from("org_api_keys")
      .upsert({
        organization_id: data.organizationId,
        provider: data.provider,
        key_enc: enc,
        key_masked: mask(data.apiKey),
        is_valid: null,
        set_by: context.userId,
        set_at: new Date().toISOString(),
      }, { onConflict: "organization_id,provider" });
    if (error) throw new Error(error.message);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "ai_key.org_set",
      entityType: "org_api_key",
      newValues: { provider: data.provider, key_masked: mask(data.apiKey) },
    });
    return { ok: true };
  });

export const deleteOrgApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    provider: Provider,
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    await supabaseAdmin
      .from("org_api_keys")
      .delete()
      .eq("organization_id", data.organizationId)
      .eq("provider", data.provider);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "ai_key.org_delete",
      entityType: "org_api_key",
      oldValues: { provider: data.provider },
    });
    return { ok: true };
  });

// ─── PERSONAL KEYS ───────────────────────────────────────────
// Personal keys are user-scoped; organizationId is required so the row is
// stored against the correct tenant (a user could have multiple memberships).
export const listMyApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgMembership(context.userId, data.organizationId);
    const { data: rows, error } = await supabaseAdmin
      .from("user_api_keys")
      .select("id, provider, key_masked, is_valid, last_checked, set_at")
      .eq("user_id", context.userId)
      .eq("organization_id", data.organizationId);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const setMyApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    provider: Provider,
    apiKey: z.string().min(10).max(500),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgMembership(context.userId, data.organizationId);
    const enc = await encrypt(data.apiKey);
    const { error } = await supabaseAdmin
      .from("user_api_keys")
      .upsert({
        user_id: context.userId,
        organization_id: data.organizationId,
        provider: data.provider,
        key_enc: enc,
        key_masked: mask(data.apiKey),
        is_valid: null,
        set_at: new Date().toISOString(),
      }, { onConflict: "user_id,organization_id,provider" });
    if (error) throw new Error(error.message);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "ai_key.user_set",
      entityType: "user_api_key",
      newValues: { provider: data.provider, key_masked: mask(data.apiKey) },
    });
    return { ok: true };
  });

export const deleteMyApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    provider: Provider,
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgMembership(context.userId, data.organizationId);
    await supabaseAdmin
      .from("user_api_keys")
      .delete()
      .eq("user_id", context.userId)
      .eq("organization_id", data.organizationId)
      .eq("provider", data.provider);
    await auditLog({
      organizationId: data.organizationId,
      actorUserId: context.userId,
      action: "ai_key.user_delete",
      entityType: "user_api_key",
      oldValues: { provider: data.provider },
    });
    return { ok: true };
  });

// ─── VALIDATE ────────────────────────────────────────────────
async function probeProvider(provider: "openai" | "anthropic" | "mistral", key: string): Promise<{ ok: boolean; status: number }> {
  try {
    if (provider === "openai") {
      const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } });
      return { ok: r.ok, status: r.status };
    }
    if (provider === "mistral") {
      const r = await fetch("https://api.mistral.ai/v1/models", { headers: { Authorization: `Bearer ${key}` } });
      return { ok: r.ok, status: r.status };
    }
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-3-5-haiku-latest", max_tokens: 1, messages: [{ role: "user", content: "ping" }] }),
    });
    return { ok: r.status !== 401 && r.status !== 403, status: r.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

async function decryptStored(encrypted: string): Promise<string | null> {
  const { data } = await supabaseAdmin.rpc("decrypt_api_key", {
    enc_key: encrypted,
    encryption_key: process.env.API_KEY_ENCRYPTION_KEY!,
  });
  return (data as string | null) ?? null;
}

export const validateOrgApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    provider: Provider,
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { data: row } = await supabaseAdmin
      .from("org_api_keys").select("key_enc")
      .eq("organization_id", data.organizationId).eq("provider", data.provider).maybeSingle();
    if (!row?.key_enc) throw new Error("Kein Key hinterlegt");
    const plain = await decryptStored(row.key_enc);
    if (!plain) throw new Error("Entschlüsselung fehlgeschlagen");
    const probe = await probeProvider(data.provider, plain);
    await supabaseAdmin.from("org_api_keys")
      .update({ is_valid: probe.ok, last_checked: new Date().toISOString() })
      .eq("organization_id", data.organizationId).eq("provider", data.provider);
    return { ok: probe.ok, status: probe.status };
  });

export const validateMyApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    provider: Provider,
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgMembership(context.userId, data.organizationId);
    const { data: row } = await supabaseAdmin
      .from("user_api_keys").select("key_enc")
      .eq("user_id", context.userId)
      .eq("organization_id", data.organizationId)
      .eq("provider", data.provider).maybeSingle();
    if (!row?.key_enc) throw new Error("Kein Key hinterlegt");
    const plain = await decryptStored(row.key_enc);
    if (!plain) throw new Error("Entschlüsselung fehlgeschlagen");
    const probe = await probeProvider(data.provider, plain);
    await supabaseAdmin.from("user_api_keys")
      .update({ is_valid: probe.ok, last_checked: new Date().toISOString() })
      .eq("user_id", context.userId)
      .eq("organization_id", data.organizationId)
      .eq("provider", data.provider);
    return { ok: probe.ok, status: probe.status };
  });

// ─── AI MODES ────────────────────────────────────────────────
const ModuleKey = z.enum([
  "live_coach", "post_call_coach", "transcription", "summarize",
  "screen_analysis", "script_coach", "contact_parsing",
]);
const Mode = z.enum(["dsgvo", "balanced", "performance"]);

export const getAiModes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ organizationId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgMembership(context.userId, data.organizationId);
    const keys = ModuleKey.options.map((m) => `ai_mode_${m}`);
    const { data: rows } = await supabaseAdmin
      .from("settings")
      .select("key, value")
      .eq("organization_id", data.organizationId)
      .in("key", keys);
    const out: Record<string, string> = {};
    for (const k of ModuleKey.options) out[k] = "balanced";
    for (const row of rows ?? []) {
      const m = row.key.replace(/^ai_mode_/, "");
      const v = typeof row.value === "string" ? row.value : (row.value as { mode?: string } | null)?.mode;
      if (v && Mode.options.includes(v as never)) out[m] = v;
    }
    return out;
  });

export const setAiMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    module: ModuleKey,
    mode: Mode,
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const { error } = await supabaseAdmin
      .from("settings")
      .upsert({
        organization_id: data.organizationId,
        key: `ai_mode_${data.module}`,
        value: data.mode,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      }, { onConflict: "organization_id,key" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ─── USAGE ───────────────────────────────────────────────────
export const getAiUsageSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    organizationId: z.string().uuid(),
    days: z.number().int().min(1).max(365).default(30),
  }).parse(i))
  .handler(async ({ context, data }) => {
    await assertOrgPermission(context.userId, data.organizationId, ADMIN_PERM);
    const since = new Date(Date.now() - data.days * 86400_000).toISOString();
    const { data: rows, error } = await supabaseAdmin
      .from("ai_usage_log")
      .select("module_key, provider, model, ai_mode, input_tokens, output_tokens, cost_usd, key_source, error_code, created_at")
      .eq("organization_id", data.organizationId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });
