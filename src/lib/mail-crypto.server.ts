// AES-GCM helpers for TanStack server functions (Cloudflare Worker / Node WebCrypto).
// Mirrors supabase/functions/_shared/mail-crypto.ts so encrypt and decrypt
// produce identical wire format ("v1:<iv_b64>:<ct_b64>").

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

async function getKey(serviceRoleKey: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest("SHA-256", enc.encode("mail-creds:v1:" + serviceRoleKey));
  return crypto.subtle.importKey("raw", material, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plain: string): Promise<string> {
  const sk = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!sk) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  if (!plain) return "";
  const key = await getKey(sk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain)));
  return `v1:${b64encode(iv)}:${b64encode(ct)}`;
}

export async function decryptSecret(token: string | null | undefined): Promise<string | null> {
  if (!token) return null;
  if (!token.startsWith("v1:")) return token; // legacy plaintext fallback
  const parts = token.split(":");
  if (parts.length !== 3) return null;
  const sk = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!sk) return null;
  try {
    const key = await getKey(sk);
    const iv = b64decode(parts[1]);
    const ct = b64decode(parts[2]);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, ct as BufferSource);
    return dec.decode(pt);
  } catch {
    return null;
  }
}
