/**
 * Centralised client-side error tracker.
 * - Generates a stable Fehler-ID per logged error (UUID-ish).
 * - Throttles duplicates within a short window.
 * - Persists a small ring buffer in sessionStorage for the FeedbackWidget.
 * - Best-effort flush to the backend (`client_errors` table) via a server fn.
 */
import { APP_VERSION } from "@/lib/version";

export type LogSeverity = "info" | "warning" | "error" | "critical";

export interface TrackedError {
  error_id: string;
  scope: string;
  message: string;
  stack?: string;
  severity: LogSeverity;
  timestamp: string;
  url: string;
  userAgent: string;
}

const STORAGE_KEY = "pvb:error-log";
const MAX_ENTRIES = 50;
const DEDUPE_WINDOW_MS = 60_000;
const recentFingerprints = new Map<string, number>();

function readLog(): TrackedError[] {
  try {
    if (typeof sessionStorage === "undefined") return [];
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TrackedError[]) : [];
  } catch { return []; }
}

function writeLog(entries: TrackedError[]) {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch { /* ignore */ }
}

function shouldThrottle(fp: string): boolean {
  const now = Date.now();
  const last = recentFingerprints.get(fp) ?? 0;
  if (now - last < DEDUPE_WINDOW_MS) return true;
  recentFingerprints.set(fp, now);
  return false;
}

function newErrorId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return (crypto as Crypto).randomUUID();
    }
  } catch { /* ignore */ }
  return `err_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

let supabaseClientPromise: Promise<typeof import("@/integrations/supabase/client").supabase> | null = null;
async function getSupabase() {
  if (!supabaseClientPromise) {
    supabaseClientPromise = import("@/integrations/supabase/client").then((m) => m.supabase);
  }
  return supabaseClientPromise;
}

async function flushToBackend(entry: TrackedError, extra?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  try {
    const { logClientError } = await import("@/lib/error-logging.functions");
    const supabase = await getSupabase();
    let userId: string | null = null;
    let orgId: string | null = null;
    try {
      const { data } = await supabase.auth.getSession();
      userId = data.session?.user?.id ?? null;
      const stored = typeof localStorage !== "undefined" ? localStorage.getItem("pvb:active-org") : null;
      if (stored) orgId = stored;
    } catch { /* ignore */ }

    await logClientError({
      data: {
        error_id: entry.error_id,
        scope: entry.scope,
        severity: entry.severity,
        message: entry.message.slice(0, 4000),
        stack: entry.stack?.slice(0, 20000) ?? null,
        url: entry.url.slice(0, 2000),
        user_agent: entry.userAgent.slice(0, 500),
        app_version: APP_VERSION,
        // user_id / organization_id are no longer accepted by the server —
        // the client cannot be trusted to set them. Server stores null.
        context: { ...extra, _client_user_id: userId, _client_org_id: orgId },
      },
    });
  } catch (err) {
    // Never let logging break the app.
    // eslint-disable-next-line no-console
    console.warn("[errorLogger] backend flush failed", err);
  }
}

export interface TrackOptions {
  severity?: LogSeverity;
  context?: Record<string, unknown>;
  /** When false, only stores locally (no backend flush). */
  remote?: boolean;
}

export function trackError(scope: string, error: unknown, options: TrackOptions | LogSeverity = {}): string {
  const opts: TrackOptions = typeof options === "string" ? { severity: options } : options;
  const severity: LogSeverity = opts.severity ?? "error";

  if (typeof window === "undefined") return newErrorId();
  const err = error instanceof Error ? error : new Error(typeof error === "string" ? error : JSON.stringify(error));
  const fp = `${scope}::${err.message.slice(0, 200)}`;
  if (shouldThrottle(fp)) {
    // Still return a fresh id so callers can show one, but do not store/flush again.
    return newErrorId();
  }
  const entry: TrackedError = {
    error_id: newErrorId(),
    scope,
    message: err.message || "Unknown error",
    stack: err.stack,
    severity,
    timestamp: new Date().toISOString(),
    url: window.location.href,
    userAgent: navigator.userAgent,
  };
  // eslint-disable-next-line no-console
  console.error(`[PVB:${scope}] (${entry.error_id})`, entry, error);
  const log = readLog();
  log.push(entry);
  writeLog(log);

  if (opts.remote !== false) {
    void flushToBackend(entry, opts.context);
  }
  return entry.error_id;
}

export function getErrorLog(): TrackedError[] {
  return readLog();
}

// Bekannt harmlose Browser-Warnungen, die wir nicht als Fehler tracken
const IGNORED_PATTERNS = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /Non-Error promise rejection captured/i,
];

function isIgnored(payload: unknown): boolean {
  const msg = typeof payload === "string"
    ? payload
    : (payload as any)?.message ?? "";
  return typeof msg === "string" && IGNORED_PATTERNS.some((re) => re.test(msg));
}

let installed = false;
export function installGlobalErrorHandlers() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (event) => {
    if (!event.error && event.target && event.target !== window) return;
    const payload = event.error ?? event.message;
    if (isIgnored(payload)) return;
    trackError("window.error", payload);
  }, true);
  window.addEventListener("unhandledrejection", (event) => {
    if (isIgnored(event.reason)) return;
    trackError("window.unhandledrejection", event.reason);
  });
}

