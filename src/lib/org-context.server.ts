// Multi-tenant safety helpers (server-only).
// EVERY server function that touches org-scoped data MUST call assertOrgPermission
// with an organizationId that came from the client (e.g. via input validator),
// not from a database lookup of "the user's first org".
//
// This eliminates the ambient-org pattern (`SELECT … LIMIT 1`) that silently
// picks an arbitrary tenant when a user is member of multiple orgs.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Throws 403 if the user is not an active member of orgId, or lacks the permission. */
export async function assertOrgPermission(
  userId: string,
  organizationId: string,
  permission?: string,
): Promise<void> {
  if (!userId || !organizationId) {
    throw new Response("Forbidden", { status: 403 });
  }
  const { data, error } = await supabaseAdmin.rpc("assert_org_permission", {
    _user_id: userId,
    _org_id: organizationId,
    _perm: permission ?? undefined,
  });
  if (error || data !== true) {
    throw new Response("Forbidden", { status: 403 });
  }
}

/** Lightweight membership check (no permission). */
export async function assertOrgMembership(userId: string, organizationId: string): Promise<void> {
  return assertOrgPermission(userId, organizationId);
}
