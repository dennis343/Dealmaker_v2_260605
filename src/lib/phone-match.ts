// Shared helpers for matching phone numbers across formats.
// Works in both the Cloudflare Worker (server) and the browser (client).
//
// Real-world DE numbers come in many shapes:
//   +49 30 1234567   →  +49301234567
//   0049 30 1234567  →  +49301234567
//   030 / 1234567    →  +49301234567   (local German → E.164)
//   030-1234567      →  +49301234567
//   017610171557     →  +4917610171557
// Provider webhooks usually deliver E.164 ("+4917…") but stored contacts are
// often saved in local DE notation ("0176…"). A strict equality match misses
// these → caller is "Unbekannt". The functions below return all reasonable
// variants so a multi-variant lookup (Supabase `.in("normalized_phone", …)`)
// + a last-N-digits suffix fallback can find the contact regardless of how
// it was originally entered.

export type CountryCode = "DE" | "AT" | "CH";

const COUNTRY_CODE: Record<CountryCode, string> = { DE: "49", AT: "43", CH: "41" };

/** Strip everything that is not a digit or a leading "+". */
export function stripPhone(input?: string | null): string {
  if (!input) return "";
  const s = String(input).trim().replace(/[^\d+]/g, "");
  // Replace 00 prefix with + (international notation)
  if (s.startsWith("00")) return "+" + s.slice(2);
  return s;
}

/** Turn a number into E.164 (best effort, default country DE). */
export function toE164(input?: string | null, country: CountryCode = "DE"): string {
  const s = stripPhone(input);
  if (!s) return "";
  if (s.startsWith("+")) return s;
  const cc = COUNTRY_CODE[country];
  // Local notation starts with "0" — drop it and prepend country code.
  if (s.startsWith("0")) return `+${cc}${s.slice(1)}`;
  // Already starts with the country code without "+"
  if (s.startsWith(cc)) return `+${s}`;
  // Bare number — assume local
  return `+${cc}${s}`;
}

/** Turn a number into local notation (e.g. +4930… → 030…). */
export function toLocal(input?: string | null, country: CountryCode = "DE"): string {
  const s = stripPhone(input);
  if (!s) return "";
  const cc = COUNTRY_CODE[country];
  if (s.startsWith(`+${cc}`)) return "0" + s.slice(cc.length + 1);
  if (s.startsWith(cc) && s.length > cc.length) return "0" + s.slice(cc.length);
  if (s.startsWith("+")) return s; // foreign — keep as-is
  return s;
}

/**
 * Build all plausible search variants for a phone number, deduplicated.
 * Use with Supabase `.in("normalized_phone", variants)`.
 */
export function phoneVariants(input?: string | null, country: CountryCode = "DE"): string[] {
  const raw = stripPhone(input);
  if (!raw) return [];
  const e164 = toE164(raw, country);
  const local = toLocal(e164, country);
  const noPlus = e164.replace(/^\+/, "");
  const set = new Set<string>([raw, e164, local, noPlus]);
  // Also drop the leading 0 in local notation just in case it was stored bare
  if (local.startsWith("0")) set.add(local.slice(1));
  return [...set].filter(Boolean);
}

/**
 * Last N significant digits (default 9) — used as a fuzzy suffix-match key.
 * Most real DE numbers are unique on their last 9 digits, which lets us
 * recognise a caller even if the stored format is unexpected.
 */
export function phoneSuffix(input?: string | null, n = 9): string {
  const digits = stripPhone(input).replace(/\D/g, "");
  return digits.slice(-n);
}
