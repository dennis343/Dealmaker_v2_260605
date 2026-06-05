// Twilio signature verification.
// Twilio signs every webhook with HMAC-SHA1(authToken, fullUrl + sortedFormParams)
// and sends the base64 result in X-Twilio-Signature.
// For WebSocket upgrades and JSON bodies, only the URL is signed.
//
// Returns null if valid, or a 403 Response if invalid.
// MUST be called BEFORE any side-effect (DB write, AI call, recording fetch).
export async function verifyTwilioSignature(
  req: Request,
  formParams: URLSearchParams | null,
): Promise<Response | null> {
  const token = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
  if (!token) return new Response("Server misconfigured", { status: 500 });

  const sigHeader = req.headers.get("x-twilio-signature") ?? "";
  if (!sigHeader) return new Response("Missing signature", { status: 403 });

  // Twilio signs the EXTERNAL URL it called. Prefer a pinned base URL from env
  // (TWILIO_PUBLIC_BASE_URL, e.g. "https://abc.functions.supabase.co") so that
  // an attacker cannot spoof the signed string via x-forwarded-* headers.
  // Falls back to forwarded headers only when no pinned base is configured.
  const url = new URL(req.url);
  const pinned = (Deno.env.get("TWILIO_PUBLIC_BASE_URL") ?? "").replace(/\/+$/, "");
  let fullUrl: string;
  if (pinned) {
    fullUrl = `${pinned}${url.pathname}${url.search}`;
  } else {
    const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
    fullUrl = `${proto}://${host}${url.pathname}${url.search}`;
  }

  // Build canonical string: URL + concat(sorted(key+value)) for form posts.
  let data = fullUrl;
  if (formParams) {
    const keys = Array.from(new Set(Array.from(formParams.keys()))).sort();
    for (const k of keys) data += k + (formParams.get(k) ?? "");
  }

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(token),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const macBuf = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(macBuf)));

  // Constant-time comparison
  if (expected.length !== sigHeader.length) {
    return new Response("Invalid signature", { status: 403 });
  }
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ sigHeader.charCodeAt(i);
  }
  if (diff !== 0) return new Response("Invalid signature", { status: 403 });
  return null;
}
