/**
 * Shared SSRF guard for outbound HTTP fetches that take user-controlled URLs
 * (M-3 hardening). Blocks loopback / private / link-local / CGNAT / multicast
 * ranges, cloud metadata endpoints, and re-checks every redirect hop.
 *
 * Worker runtime: we cannot reliably do DNS pre-resolution, so we rely on
 * strict hostname/literal-IP checks AND manual redirect following with a
 * per-hop check. This catches the common "follow redirect to 169.254.169.254"
 * SSRF pattern.
 */

export function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (
    h === "localhost" ||
    h === "ip6-localhost" ||
    h === "ip6-loopback" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".lan") ||
    h.endsWith(".intranet") ||
    h.endsWith(".corp")
  ) return true;

  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = parseInt(v4[1], 10);
    const b = parseInt(v4[2], 10);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;          // AWS/GCP metadata + link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;                         // multicast / reserved
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    return false;
  }

  if (h.includes(":")) {
    if (h === "::1" || h === "::") return true;
    if (h.startsWith("fc") || h.startsWith("fd")) return true; // ULA
    if (h.startsWith("fe80")) return true;                     // link-local
    if (h.startsWith("ff")) return true;                       // multicast
    // IPv4-mapped IPv6 (::ffff:a.b.c.d)
    if (h.startsWith("::ffff:")) {
      const tail = h.slice("::ffff:".length);
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(tail)) return isBlockedHost(tail);
    }
    return true; // unknown IPv6 literal → deny
  }

  return false;
}

export function assertSafeUrl(u: URL): void {
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Nur http(s)-URLs erlaubt");
  }
  if (isBlockedHost(u.hostname)) {
    throw new Error("Interne/private Hosts sind nicht erlaubt");
  }
  // Disallow non-default credentials/userinfo in URL.
  if (u.username || u.password) {
    throw new Error("URLs mit Userinfo sind nicht erlaubt");
  }
}

export interface SafeFetchInit extends Omit<RequestInit, "redirect"> {
  maxRedirects?: number;
}

/**
 * fetch() replacement that:
 *  - validates the initial URL,
 *  - follows redirects manually,
 *  - re-validates the URL of every hop (defense against follow-to-metadata).
 * Returns the final Response and the URL it came from.
 */
export async function safeFetch(
  url: URL | string,
  init: SafeFetchInit = {},
): Promise<{ response: Response; finalUrl: URL }> {
  const max = init.maxRedirects ?? 5;
  let current = url instanceof URL ? url : new URL(url);

  for (let hop = 0; hop <= max; hop++) {
    assertSafeUrl(current);
    const { maxRedirects: _omit, ...fetchInit } = init;
    void _omit;
    const response = await fetch(current.toString(), {
      ...fetchInit,
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get("location");
      if (!loc) return { response, finalUrl: current };
      try {
        current = new URL(loc, current);
      } catch {
        throw new Error("Ungültige Redirect-Ziel-URL");
      }
      continue;
    }
    return { response, finalUrl: current };
  }
  throw new Error("Zu viele Weiterleitungen");
}
