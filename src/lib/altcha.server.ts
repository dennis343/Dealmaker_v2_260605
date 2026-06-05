// ALTCHA server helpers — proof-of-work CAPTCHA verification.
//
// HMAC-Key Strategie:
//  1. Wenn `ALTCHA_HMAC_SECRET` gesetzt ist → direkt verwenden.
//  2. Sonst: deterministische HKDF-SHA256-Ableitung aus einem projekt-gebundenen
//     Server-Secret (`INBOUND_MAIL_HMAC_SECRET`, sonst `SUPABASE_SERVICE_ROLE_KEY`)
//     mit Info-Tag "altcha-v1". Damit ist der Key stabil pro Projekt, ohne dass
//     ein neues Secret gesetzt werden muss.
// v1-API ist mit dem `altcha` Widget (3.x) kompatibel.
import { createChallenge, verifySolution } from "altcha-lib/v1";

const enc = new TextEncoder();

async function hkdfSha256(ikm: Uint8Array, info: string, length = 32): Promise<Uint8Array> {
  // HKDF mit leerem Salt (RFC 5869). Cloudflare-Worker-WebCrypto unterstützt HKDF nativ.
  const baseKey = await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0) as BufferSource,
      info: enc.encode(info) as BufferSource,
    },
    baseKey,
    length * 8,
  );
  return new Uint8Array(bits);
}

function toHex(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += b.toString(16).padStart(2, "0");
  return s;
}

let cachedKey: string | null = null;

async function getAltchaHmacKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  const explicit = process.env.ALTCHA_HMAC_SECRET;
  if (explicit && explicit.length >= 16) {
    cachedKey = explicit;
    return cachedKey;
  }
  const seed =
    process.env.INBOUND_MAIL_HMAC_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!seed) {
    throw new Error("ALTCHA: kein HMAC-Seed verfügbar (ALTCHA_HMAC_SECRET / INBOUND_MAIL_HMAC_SECRET / SUPABASE_SERVICE_ROLE_KEY fehlen)");
  }
  const derived = await hkdfSha256(enc.encode(seed), "altcha-v1", 32);
  cachedKey = toHex(derived);
  return cachedKey;
}

export interface AltchaChallenge {
  algorithm: string;
  challenge: string;
  maxnumber?: number;
  salt: string;
  signature: string;
}

export async function issueAltchaChallenge(opts?: { maxNumber?: number; expiresInSec?: number }): Promise<AltchaChallenge> {
  const hmacKey = await getAltchaHmacKey();
  const expires = new Date(Date.now() + (opts?.expiresInSec ?? 60 * 10) * 1000);
  const challenge = await createChallenge({
    hmacKey,
    maxnumber: opts?.maxNumber ?? 200_000, // ~1–2s auf einem modernen Browser
    expires,
  });
  return challenge;
}

export async function verifyAltchaPayload(payload: string | null | undefined): Promise<boolean> {
  if (!payload) return false;
  try {
    const hmacKey = await getAltchaHmacKey();
    return await verifySolution(payload, hmacKey, true);
  } catch (err) {
    console.error("[altcha] verify failed", err);
    return false;
  }
}
