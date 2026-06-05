// Shared auth helpers for internal Lovable-Cloud edge functions.
// requireServiceRole — used by functions called only from server-side code
// (or from other edge functions). Rejects anonymous internet callers that
// guess UUIDs of recordings/sessions.
//
// Uses constant-time comparison to avoid leaking the service-role key length
// or prefix via timing side channels (N-1).
export function requireServiceRole(req: Request): Response | null {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!key) return new Response("Unauthorized", { status: 401 });
  const expected = `Bearer ${key}`;
  const got = req.headers.get("authorization") ?? req.headers.get("Authorization") ?? "";
  if (!timingSafeEqualString(expected, got)) {
    return new Response("Unauthorized", { status: 401 });
  }
  return null;
}

function timingSafeEqualString(a: string, b: string): boolean {
  // Always compare on the same buffer length (the longer of the two) so the
  // loop cost does not leak which string was shorter.
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}
