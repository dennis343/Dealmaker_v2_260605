// Verifies that an internal cron/scheduled-job request is authorized.
// Accepts either:
//   - Header `x-cron-key: <CRON_SECRET>`
//   - Header `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`
// Returns null when authorized, otherwise a 401 Response to return immediately.
//
// Do NOT accept the Supabase publishable/anon key here — it is bundled into
// the public client and would let anyone trigger these endpoints.
export function checkCronAuth(request: Request): Response | null {
  const cronSecret = process.env.CRON_SECRET;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const provided = request.headers.get("x-cron-key") || "";
  if (cronSecret && provided && provided === cronSecret) return null;

  const auth = request.headers.get("authorization") || "";
  if (serviceRole && auth.startsWith("Bearer ") && auth.slice(7) === serviceRole) {
    return null;
  }

  return new Response("unauthorized", { status: 401 });
}
