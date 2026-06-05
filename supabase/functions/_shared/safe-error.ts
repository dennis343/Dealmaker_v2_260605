/**
 * M-7: Sanitize upstream/internal errors before returning them over HTTP.
 *
 * Logs the full error server-side and returns a stable, non-leaky shape to
 * the caller. Never include stack traces, vendor messages, IDs, or secrets
 * in the returned `message` — those go to console only.
 */

export type SafeErrorCode =
  | "internal_error"
  | "upstream_unavailable"
  | "validation_failed"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "conflict";

export interface SafeErrorBody {
  code: SafeErrorCode;
  message: string;
  // Stable correlation id callers can quote to support.
  error_id: string;
}

function newErrorId(): string {
  // 12 random bytes hex — collision-safe for log correlation.
  const buf = new Uint8Array(12);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

const DEFAULT_MESSAGE: Record<SafeErrorCode, string> = {
  internal_error: "Interner Fehler. Bitte erneut versuchen.",
  upstream_unavailable: "Ein angeschlossener Dienst ist gerade nicht erreichbar.",
  validation_failed: "Eingabe ungültig.",
  unauthorized: "Nicht angemeldet.",
  forbidden: "Keine Berechtigung.",
  not_found: "Nicht gefunden.",
  rate_limited: "Zu viele Anfragen. Bitte später erneut versuchen.",
  conflict: "Konflikt mit aktuellem Zustand.",
};

const STATUS: Record<SafeErrorCode, number> = {
  internal_error: 500,
  upstream_unavailable: 502,
  validation_failed: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  rate_limited: 429,
  conflict: 409,
};

/**
 * Build a sanitized JSON error response. Logs the original error verbatim.
 */
export function safeError(
  code: SafeErrorCode,
  err: unknown,
  opts: { scope: string; messageOverride?: string; extraHeaders?: HeadersInit } = { scope: "unknown" },
): Response {
  const error_id = newErrorId();
  // Full detail to server logs only.
  console.error(`[${opts.scope}] error_id=${error_id} code=${code}`, err);
  const body: SafeErrorBody = {
    code,
    message: opts.messageOverride ?? DEFAULT_MESSAGE[code],
    error_id,
  };
  return new Response(JSON.stringify(body), {
    status: STATUS[code],
    headers: {
      "content-type": "application/json",
      ...(opts.extraHeaders ?? {}),
    },
  });
}

/**
 * Convenience wrapper for upstream calls (Twilio, OpenAI, IMAP, SMTP, …).
 * Maps common error shapes to upstream_unavailable / internal_error.
 */
export function safeUpstreamError(err: unknown, scope: string, extraHeaders?: HeadersInit): Response {
  const msg = err instanceof Error ? err.message : String(err);
  // Network/TLS/timeout style errors → upstream
  if (/(ECONN|ETIMED|ENETUNREACH|fetch failed|aborted|timeout)/i.test(msg)) {
    return safeError("upstream_unavailable", err, { scope, extraHeaders });
  }
  return safeError("internal_error", err, { scope, extraHeaders });
}
