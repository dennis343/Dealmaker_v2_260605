// Shared AES-GCM helpers for IMAP/SMTP credentials at rest.
//
// v2 (current): HKDF-SHA256(serviceRoleKey, salt=MAIL_CRYPTO_SALT, info="mail-creds:v2")
//   → AES-GCM-256 key. Storage: "v2:<iv_b64>:<ct_b64>".
// v1 (legacy): SHA-256("mail-creds:v1:"+key) → AES-GCM-256. Still decryptable
//   for migration; new writes always use v2.
//
// A missing/empty token returns null. A NON-prefixed value is rejected (no
// silent plaintext fallback) to prevent attackers from injecting plaintext
// credentials by writing to the column directly.
//
// MAIL_CRYPTO_SALT (env, optional): 16+ random bytes base64. If unset we
// fall back to a deterministic salt derived from the service-role key so
// existing deployments keep working — set MAIL_CRYPTO_SALT in production
// for proper KDF separation.

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64encode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function b64decode(s: string): Uint8Array {
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// --- v1 (legacy) -----------------------------------------------------------
async function getKeyV1(serviceRoleKey: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest("SHA-256", enc.encode("mail-creds:v1:" + serviceRoleKey));
  return crypto.subtle.importKey("raw", material, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

// --- v2 (HKDF-SHA256) ------------------------------------------------------
async function getSaltV2(serviceRoleKey: string): Promise<Uint8Array> {
  const fromEnv = (typeof Deno !== "undefined" ? Deno.env.get("MAIL_CRYPTO_SALT") : "") || "";
  if (fromEnv) {
    try { return b64decode(fromEnv); } catch { /* fall through */ }
  }
  // Deterministic fallback so existing installs without env still get a
  // distinct, non-trivial salt (not the same as the v1 derivation).
  const salt = await crypto.subtle.digest("SHA-256", enc.encode("mail-creds-salt:v2:" + serviceRoleKey));
  return new Uint8Array(salt);
}

async function getKeyV2(serviceRoleKey: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey("raw", enc.encode(serviceRoleKey), "HKDF", false, ["deriveKey"]);
  const salt = await getSaltV2(serviceRoleKey);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: enc.encode("mail-creds:v2") },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptSecret(plain: string, serviceRoleKey: string): Promise<string> {
  if (!plain) return "";
  const key = await getKeyV2(serviceRoleKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain)));
  return `v2:${b64encode(iv)}:${b64encode(ct)}`;
}

export async function decryptSecret(token: string | null | undefined, serviceRoleKey: string): Promise<string | null> {
  if (!token) return null;
  const parts = token.split(":");
  if (parts.length !== 3) return null;
  const [version, ivB64, ctB64] = parts;
  if (version !== "v1" && version !== "v2") {
    // Silent plaintext fallback removed (M-1). Unknown/legacy plaintext
    // values must be re-encrypted via the migration path before they can be
    // read again.
    return null;
  }
  try {
    const key = version === "v2" ? await getKeyV2(serviceRoleKey) : await getKeyV1(serviceRoleKey);
    const iv = b64decode(ivB64);
    const ct = b64decode(ctB64);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
    return dec.decode(pt);
  } catch {
    return null;
  }
}

/** True for v1 tokens that should be re-encrypted to v2 on next successful use. */
export function isLegacyEncryptedToken(token: string | null | undefined): boolean {
  return typeof token === "string" && token.startsWith("v1:");
}
