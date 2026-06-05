// Shared AI provider helper for edge functions.
// Resolves API key (personal -> org -> system), executes the call against the
// appropriate provider, and logs usage to ai_usage_log.
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

export type AiMode = "dsgvo" | "balanced" | "performance";
export type AiModule =
  | "live_coach"
  | "post_call_coach"
  | "transcription"
  | "summarize"
  | "screen_analysis"
  | "script_coach"
  | "contact_parsing";

const SETTING_KEY: Record<AiModule, string> = {
  live_coach: "ai_mode_live_coach",
  post_call_coach: "ai_mode_post_call_coach",
  transcription: "ai_mode_transcription",
  summarize: "ai_mode_summarize",
  screen_analysis: "ai_mode_screen_analysis",
  script_coach: "ai_mode_script_coach",
  contact_parsing: "ai_mode_contact_parsing",
};

// Mode -> default model per module.
const MODEL_MAP: Record<AiModule, Record<AiMode, { provider: string; model: string }>> = {
  live_coach: {
    dsgvo: { provider: "mistral", model: "mistral-small-latest" },
    balanced: { provider: "google", model: "google/gemini-2.5-flash" },
    performance: { provider: "google", model: "google/gemini-2.5-pro" },
  },
  post_call_coach: {
    dsgvo: { provider: "mistral", model: "mistral-large-latest" },
    balanced: { provider: "google", model: "google/gemini-2.5-pro" },
    performance: { provider: "openai", model: "openai/gpt-5" },
  },
  transcription: {
    dsgvo: { provider: "mistral", model: "voxtral" },
    balanced: { provider: "openai", model: "whisper-1" },
    performance: { provider: "openai", model: "whisper-1" },
  },
  summarize: {
    dsgvo: { provider: "mistral", model: "mistral-small-latest" },
    balanced: { provider: "google", model: "google/gemini-2.5-flash" },
    performance: { provider: "google", model: "google/gemini-2.5-pro" },
  },
  screen_analysis: {
    dsgvo: { provider: "mistral", model: "pixtral-12b" },
    balanced: { provider: "google", model: "google/gemini-2.5-flash" },
    performance: { provider: "google", model: "google/gemini-2.5-pro" },
  },
  script_coach: {
    dsgvo: { provider: "mistral", model: "mistral-small-latest" },
    balanced: { provider: "google", model: "google/gemini-2.5-flash" },
    performance: { provider: "openai", model: "openai/gpt-5" },
  },
  contact_parsing: {
    dsgvo: { provider: "mistral", model: "mistral-small-latest" },
    balanced: { provider: "google", model: "google/gemini-2.5-flash-lite" },
    performance: { provider: "google", model: "google/gemini-2.5-flash" },
  },
};

interface ResolveKeyResult {
  apiKey: string;
  source: "personal" | "org" | "system";
  /** When system fallback uses Lovable AI Gateway, this is "lovable". */
  routeProvider: string;
}

async function decryptKey(supabase: SupabaseClient, encrypted: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("decrypt_api_key", {
    enc_key: encrypted,
    encryption_key: Deno.env.get("API_KEY_ENCRYPTION_KEY")!,
  });
  if (error || !data) return null;
  return data as string;
}

async function resolveApiKey(
  supabase: SupabaseClient,
  provider: string,
  organizationId: string,
  userId: string | null,
): Promise<ResolveKeyResult> {
  // 1. personal key
  if (userId) {
    const { data: uk } = await supabase
      .from("user_api_keys")
      .select("key_enc")
      .eq("user_id", userId)
      .eq("provider", provider)
      .eq("is_valid", true)
      .maybeSingle();
    if (uk?.key_enc) {
      const k = await decryptKey(supabase, uk.key_enc);
      if (k) return { apiKey: k, source: "personal", routeProvider: provider };
    }
  }

  // 2. org key
  const { data: ok } = await supabase
    .from("org_api_keys")
    .select("key_enc")
    .eq("organization_id", organizationId)
    .eq("provider", provider)
    .eq("is_valid", true)
    .maybeSingle();
  if (ok?.key_enc) {
    const k = await decryptKey(supabase, ok.key_enc);
    if (k) return { apiKey: k, source: "org", routeProvider: provider };
  }

  // 3. system fallback — Lovable AI Gateway covers google/openai
  const lovable = Deno.env.get("LOVABLE_API_KEY");
  if (lovable && (provider === "google" || provider === "openai")) {
    return { apiKey: lovable, source: "system", routeProvider: "lovable" };
  }
  // Per-provider env fallback (set by user in secrets, optional)
  const envMap: Record<string, string> = {
    openai: "OPENAI_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
    mistral: "MISTRAL_API_KEY",
    google: "GOOGLE_API_KEY",
  };
  const v = Deno.env.get(envMap[provider] ?? "");
  if (v) return { apiKey: v, source: "system", routeProvider: provider };
  throw new Error(`No API key available for provider ${provider}`);
}

async function getMode(
  supabase: SupabaseClient,
  organizationId: string,
  module: AiModule,
): Promise<AiMode> {
  const { data } = await supabase
    .from("settings")
    .select("value")
    .eq("organization_id", organizationId)
    .eq("key", SETTING_KEY[module])
    .maybeSingle();
  const raw = data?.value;
  const v = typeof raw === "string" ? raw : (raw as { mode?: string } | null)?.mode;
  if (v === "dsgvo" || v === "balanced" || v === "performance") return v;
  return "balanced";
}

async function priceFor(
  supabase: SupabaseClient,
  provider: string,
  model: string,
  inTok: number,
  outTok: number,
): Promise<number> {
  const { data } = await supabase
    .from("ai_model_pricing")
    .select("input_per_1m, output_per_1m")
    .eq("provider", provider)
    .eq("model", model)
    .maybeSingle();
  if (!data) return 0;
  return (
    (inTok / 1_000_000) * Number(data.input_per_1m) +
    (outTok / 1_000_000) * Number(data.output_per_1m)
  );
}

export interface ResolveModuleEndpointOptions {
  module: AiModule;
  organizationId: string;
  userId?: string | null;
  sessionId?: string | null;
  overrideModel?: { provider: string; model: string };
}

/**
 * Lower-level helper for callers that need to manage the HTTP request themselves
 * (custom timeouts, retries, streaming). Resolves API key + module config and
 * returns a `logUsage()` callback that writes to ai_usage_log.
 */
export async function resolveModuleEndpoint(opts: ResolveModuleEndpointOptions) {
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const mode = await getMode(supabase, opts.organizationId, opts.module);
  const target = opts.overrideModel ?? MODEL_MAP[opts.module][mode];
  const { apiKey, source, routeProvider } = await resolveApiKey(
    supabase,
    target.provider,
    opts.organizationId,
    opts.userId ?? null,
  );

  let url = "";
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (routeProvider === "lovable" || target.provider === "google" || target.provider === "openai") {
    url = "https://ai.gateway.lovable.dev/v1/chat/completions";
    headers.Authorization = `Bearer ${apiKey}`;
  } else if (target.provider === "anthropic") {
    url = "https://api.anthropic.com/v1/messages";
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (target.provider === "mistral") {
    url = "https://api.mistral.ai/v1/chat/completions";
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    throw new Error(`Unsupported provider: ${target.provider}`);
  }

  return {
    url,
    headers,
    mode,
    model: target.model,
    provider: target.provider,
    keySource: source,
    async logUsage(inTok: number, outTok: number, errorCode?: string | null) {
      const cost = await priceFor(supabase, target.provider, target.model, inTok, outTok);
      await supabase.from("ai_usage_log").insert({
        organization_id: opts.organizationId,
        module_key: opts.module,
        provider: target.provider,
        model: target.model,
        ai_mode: mode,
        input_tokens: inTok,
        output_tokens: outTok,
        cost_usd: cost,
        key_source: source,
        user_id: opts.userId ?? null,
        session_id: opts.sessionId ?? null,
        error_code: errorCode ?? null,
      });
    },
  };
}

export interface CallModuleAiOptions {
  module: AiModule;
  organizationId: string;
  userId?: string | null;
  sessionId?: string | null;
  /** OpenAI-compatible chat messages */
  messages: Array<{ role: string; content: unknown }>;
  tools?: unknown[];
  toolChoice?: unknown;
  /** Override model selection (rare). */
  overrideModel?: { provider: string; model: string };
}

/**
 * Call an AI module honoring the org's mode setting and the personal -> org -> system key hierarchy.
 * Returns the raw provider response plus usage metadata. Always logs to ai_usage_log.
 */
export async function callModuleAi(opts: CallModuleAiOptions) {
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const mode = await getMode(supabase, opts.organizationId, opts.module);
  const target = opts.overrideModel ?? MODEL_MAP[opts.module][mode];
  const { apiKey, source, routeProvider } = await resolveApiKey(
    supabase,
    target.provider,
    opts.organizationId,
    opts.userId ?? null,
  );

  let url = "";
  const headers: Record<string, string> = { "content-type": "application/json" };
  let body: Record<string, unknown> = {};

  if (routeProvider === "lovable" || target.provider === "google" || target.provider === "openai") {
    url = "https://ai.gateway.lovable.dev/v1/chat/completions";
    headers.Authorization = `Bearer ${apiKey}`;
    body = {
      model: target.model,
      messages: opts.messages,
      ...(opts.tools ? { tools: opts.tools } : {}),
      ...(opts.toolChoice ? { tool_choice: opts.toolChoice } : {}),
    };
  } else if (target.provider === "anthropic") {
    url = "https://api.anthropic.com/v1/messages";
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    body = { model: target.model, max_tokens: 4096, messages: opts.messages };
  } else if (target.provider === "mistral") {
    url = "https://api.mistral.ai/v1/chat/completions";
    headers.Authorization = `Bearer ${apiKey}`;
    body = { model: target.model, messages: opts.messages, ...(opts.tools ? { tools: opts.tools } : {}) };
  } else {
    throw new Error(`Unsupported provider: ${target.provider}`);
  }

  let inTok = 0;
  let outTok = 0;
  let json: Record<string, unknown> = {};
  let errMsg: string | null = null;
  try {
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
    if (!r.ok) {
      errMsg = `HTTP ${r.status}: ${await r.text()}`;
      throw new Error(errMsg);
    }
    json = await r.json();
    const usage = (json as { usage?: { prompt_tokens?: number; completion_tokens?: number; input_tokens?: number; output_tokens?: number } }).usage;
    if (usage) {
      inTok = usage.prompt_tokens ?? usage.input_tokens ?? 0;
      outTok = usage.completion_tokens ?? usage.output_tokens ?? 0;
    }
    return { response: json, mode, model: target.model, provider: target.provider, keySource: source, inputTokens: inTok, outputTokens: outTok };
  } finally {
    const cost = await priceFor(supabase, target.provider, target.model, inTok, outTok);
    await supabase.from("ai_usage_log").insert({
      organization_id: opts.organizationId,
      module_key: opts.module,
      provider: target.provider,
      model: target.model,
      ai_mode: mode,
      input_tokens: inTok,
      output_tokens: outTok,
      cost_usd: cost,
      key_source: source,
      user_id: opts.userId ?? null,
      session_id: opts.sessionId ?? null,
      error_code: errMsg ? errMsg.slice(0, 80) : null,
    });
    if (errMsg) console.error(`[aiProvider:${opts.module}] ${errMsg}`);
  }
}
