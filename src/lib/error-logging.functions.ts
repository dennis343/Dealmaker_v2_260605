import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { createHash } from "crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// SECURITY: We deliberately do NOT accept caller-supplied user_id /
// organization_id. The function runs without auth so the client could
// otherwise spoof errors against any organization. We always persist these
// fields as null; if/when we need user context, we will derive it from the
// verified Supabase session via middleware instead of trusting the body.
const PayloadSchema = z.object({
  error_id: z.string().min(8).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  scope: z.string().min(1).max(120),
  severity: z.enum(["info", "warning", "error", "critical"]).default("error"),
  message: z.string().min(1).max(2000),
  stack: z.string().max(4096).optional().nullable(),
  url: z.string().max(2000).optional().nullable(),
  user_agent: z.string().max(500).optional().nullable(),
  app_version: z.string().max(40).optional().nullable(),
  // Context is bounded server-side after parse to avoid log-flood payloads.
  context: z.record(z.string(), z.unknown()).optional(),
});

const RATE_LIMIT_PER_MIN = 20;

function clampContext(ctx: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!ctx) return {};
  const s = JSON.stringify(ctx);
  if (s.length <= 4096) return ctx;
  return { _truncated: true, _size: s.length, sample: s.slice(0, 3800) };
}

function callerFingerprint(): string {
  let ip = "unknown";
  let ua = "unknown";
  try { ip = getRequestIP({ xForwardedFor: true }) || "unknown"; } catch { /* outside request */ }
  try { ua = getRequestHeader("user-agent") || "unknown"; } catch { /* outside request */ }
  return createHash("sha256").update(`${ip}|${ua}`).digest("hex").slice(0, 32);
}

export const logClientError = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => PayloadSchema.parse(input))
  .handler(async ({ data }) => {
    // M-4: throttle anonymous error logging per (IP, UA) fingerprint.
    try {
      const fp = callerFingerprint();
      const { data: count, error: rlErr } = await supabaseAdmin.rpc(
        "bump_client_error_rate",
        { _fp: fp, _limit: RATE_LIMIT_PER_MIN },
      );
      if (!rlErr && typeof count === "number" && count > RATE_LIMIT_PER_MIN) {
        return { ok: false as const, error_id: data.error_id, rate_limited: true as const };
      }
    } catch (err) {
      // Fail-open on rate-limit infrastructure errors; logging must not crash the app.
      console.error("[logClientError] rate-limit check failed", err);
    }

    try {
      await supabaseAdmin.from("client_errors").upsert(
        {
          error_id: data.error_id,
          scope: data.scope,
          severity: data.severity,
          message: data.message,
          stack: data.stack ?? null,
          url: data.url ?? null,
          user_agent: data.user_agent ?? null,
          app_version: data.app_version ?? null,
          // Never trust client-supplied identity — see comment above.
          organization_id: null,
          user_id: null,
          context: clampContext(data.context) as never,
        },
        { onConflict: "error_id", ignoreDuplicates: true },
      );
      return { ok: true as const, error_id: data.error_id };
    } catch (err) {
      console.error("[logClientError] failed to persist", err);
      return { ok: false as const, error_id: data.error_id };
    }
  });

