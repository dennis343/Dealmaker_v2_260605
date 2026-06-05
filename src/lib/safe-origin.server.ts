import { getRequestHost, getRequestHeader } from "@tanstack/react-start/server";

/**
 * Resolve a trusted origin (scheme://host) for building OAuth redirect URIs
 * and outbound webhook URLs.
 *
 * Order of precedence:
 *  1. process.env.APP_ORIGIN — explicit, deployment-pinned origin (recommended)
 *  2. process.env.SITE_URL / VITE_SITE_URL — legacy alias (still honored)
 *  3. Request `Origin` / `Referer` headers (only if host is on the allowlist)
 *  4. Request `Host` header (only if host is on the allowlist)
 *  5. throws — never echo an arbitrary Host header into a redirect_uri
 *
 * Allowlist sources (all merged):
 *  - APP_ORIGIN_ALLOWLIST: comma-separated list of host[:port] entries
 *  - localhost / 127.0.0.1 (any port) — always allowed for dev
 *  - *.lovable.app / *.lovable.dev — preview & published Lovable hosts
 *  - the pinned origin's host (APP_ORIGIN / SITE_URL) — implicitly allowed
 */

function readPinnedOrigin(): string | null {
  const raw =
    process.env.APP_ORIGIN ||
    process.env.SITE_URL ||
    process.env.VITE_SITE_URL ||
    null;
  if (!raw) return null;
  // Strip whitespace (incl. trailing/leading spaces from env var input) and trailing slashes
  return raw.trim().replace(/\s+/g, "").replace(/\/+$/, "");
}

function pinnedHost(): string | null {
  const pinned = readPinnedOrigin();
  if (!pinned) return null;
  try {
    return new URL(pinned).host.toLowerCase();
  } catch {
    return null;
  }
}

function parseAllowlist(): string[] {
  const raw = process.env.APP_ORIGIN_ALLOWLIST ?? "";
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().split(":")[0];
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}

function isLovableHost(host: string): boolean {
  const h = host.toLowerCase().split(":")[0];
  return h.endsWith(".lovable.app") || h.endsWith(".lovable.dev");
}

function isAllowed(host: string): boolean {
  const h = host.toLowerCase();
  if (isLocalHost(h)) return true;
  if (isLovableHost(h)) return true;
  if (parseAllowlist().includes(h)) return true;
  const pinned = pinnedHost();
  if (pinned && pinned === h) return true;
  return false;
}

function originFromHeaderValue(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

/**
 * Returns the trusted origin (no trailing slash). Throws only if no pinned
 * origin is configured AND the request host is not on the allowlist.
 */
export function getTrustedOrigin(): string {
  const pinned = readPinnedOrigin();
  if (pinned) return pinned;

  // Try Origin header
  const originHeader = originFromHeaderValue(getRequestHeader("origin"));
  if (originHeader) {
    const host = new URL(originHeader).host;
    if (isAllowed(host)) return originHeader.replace(/\/+$/, "");
  }
  // Try Referer header
  const refererOrigin = originFromHeaderValue(getRequestHeader("referer"));
  if (refererOrigin) {
    const host = new URL(refererOrigin).host;
    if (isAllowed(host)) return refererOrigin.replace(/\/+$/, "");
  }
  // Fall back to Host header
  const host = getRequestHost();
  if (host && isAllowed(host)) {
    const proto = isLocalHost(host) ? "http" : "https";
    return `${proto}://${host}`;
  }
  throw new Error(
    "Origin nicht ermittelbar. Bitte SITE_URL oder APP_ORIGIN als Server-Secret setzen (z. B. https://pvb.eskalator.app)."
  );
}
