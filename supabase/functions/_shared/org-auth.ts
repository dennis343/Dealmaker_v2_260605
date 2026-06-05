// Shared org-membership assertion for Supabase Edge Functions.
//
// Use BEFORE any service-role read/write that depends on a client-supplied
// `organization_id` / `dealId` / `case_id`. Returns silently if the user is
// an active member of the org; otherwise throws a Response that the caller
// should return directly (or rethrow).
//
// Pattern (canonical):
//
//   const admin = createClient(SUPABASE_URL, SERVICE_KEY);
//   const userId = await requireUserId(req);
//   await assertOrgMember(admin, userId, organization_id);
//   // …now safe to use `admin` with the client-supplied organization_id
//
// Reference implementation mirrors src/lib/org-context.server.ts.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function authErr(msg: string, status: number, code = "forbidden") {
  return new Response(JSON.stringify({ error: msg, code }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Validate the bearer token from the request and return the user id. Throws Response on failure. */
export async function requireUserId(req: Request): Promise<string> {
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    throw authErr("missing auth", 401, "unauthorized");
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data?.user) {
    throw authErr("invalid session", 401, "unauthorized");
  }
  return data.user.id;
}

/** Throws Response(403) unless the user is an active member of organizationId. */
export async function assertOrgMember(
  admin: SupabaseClient,
  userId: string,
  organizationId: string,
): Promise<void> {
  if (!userId || !organizationId) {
    throw authErr("forbidden", 403);
  }
  const { data, error } = await admin
    .from("organization_members")
    .select("id, status")
    .eq("user_id", userId)
    .eq("organization_id", organizationId)
    .eq("status", "active")
    .maybeSingle();
  if (error || !data) {
    throw authErr("not a member of this organization", 403);
  }
}

/**
 * Combined helper: validate JWT and assert membership in one call.
 * Returns the verified userId.
 */
export async function requireOrgMember(
  req: Request,
  admin: SupabaseClient,
  organizationId: string,
): Promise<string> {
  const userId = await requireUserId(req);
  await assertOrgMember(admin, userId, organizationId);
  return userId;
}
