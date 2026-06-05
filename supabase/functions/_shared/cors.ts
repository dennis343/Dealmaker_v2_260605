/**
 * N-2: CORS allowlist for Edge Functions.
 *
 * Reads `ALLOWED_ORIGINS` from env (comma-separated). Reflects the request
 * Origin back only when it matches the allowlist. Falls back to the published
 * domains of this Lovable project (provided via PUBLIC_APP_ORIGINS) so
 * Twilio/Stripe webhooks (no Origin header) keep working.
 *
 * Usage:
 *   import { buildCorsHeaders, preflight } from "../_shared/cors.ts";
 *   const cors = buildCorsHeaders(req);
 *   if (req.method === "OPTIONS") return preflight(cors);
 *   return new Response(JSON.stringify(payload), { headers: { ...cors, "content-type": "application/json" } });
 */

const ENV = (k: string) =>
  (globalThis as { Deno?: { env?: { get(k: string): string | undefined } } }).Deno?.env?.get(k) ?? "";

function parseList(v: string): string[] {
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}

// Hardcoded fallback: published + stable + custom-domain URLs for this project.
// Override via ALLOWED_ORIGINS secret (comma-separated) for additional domains.
const DEFAULT_ORIGINS = [
  "https://pvb.eskalator.app",
  "https://verbracken-lead-compass.lovable.app",
  "*.lovable.app",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:8080",
];

function allowlist(): string[] {
  return [
    ...parseList(ENV("ALLOWED_ORIGINS")),
    ...parseList(ENV("PUBLIC_APP_ORIGINS")),
    ...DEFAULT_ORIGINS,
  ];
}

function isAllowed(origin: string, list: string[]): boolean {
  if (list.length === 0) return false;
  return list.some((entry) => {
    if (entry === origin) return true;
    // Wildcard subdomain support: *.example.com
    if (entry.startsWith("*.")) {
      const suffix = entry.slice(1); // ".example.com"
      try {
        const host = new URL(origin).hostname;
        return host === entry.slice(2) || host.endsWith(suffix);
      } catch { return false; }
    }
    return false;
  });
}

export function buildCorsHeaders(req: Request, allowedHeaders = "authorization, x-client-info, apikey, content-type"): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const list = allowlist();
  const allowed = origin && isAllowed(origin, list);
  // No Origin (server-to-server, webhooks): no CORS headers needed.
  if (!origin) return {};
  if (!allowed) {
    // Do NOT echo arbitrary origins. Browsers will block the response → safe default.
    return { vary: "Origin" };
  }
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": allowedHeaders,
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
}

export function preflight(cors: Record<string, string>): Response {
  return new Response(null, { status: 204, headers: cors });
}
