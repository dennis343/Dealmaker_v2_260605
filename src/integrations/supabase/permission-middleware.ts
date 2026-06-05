// Server-side permission middleware: extends requireSupabaseAuth and verifies
// that the authenticated user holds at least one of the given permission
// strings (or "all", or has the "Super Admin" role) within their active
// organization. Adds context.organizationId + context.permissions for handlers.
//
// Use INSTEAD OF requireSupabaseAuth on any server function that performs
// privileged work (admin user management, API key/webhook admin, system
// settings, integration secrets, etc.). Defense-in-depth even if RLS or the
// handler also performs its own check.

import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "./auth-middleware";
import { supabaseAdmin } from "./client.server";

type RoleEmbed = { name: string | null; permissions: unknown };
type MembershipRow = {
  organization_id: string;
  roles: RoleEmbed | null;
};

export function requirePermission(...permissions: string[]) {
  if (permissions.length === 0) {
    throw new Error("requirePermission() requires at least one permission name");
  }

  return createMiddleware({ type: "function" })
    .middleware([requireSupabaseAuth])
    .server(async ({ next, context }) => {
      const { userId } = context;

      // Explicit FK disambiguation via role_id; !inner filters out memberships
      // without a role. maybeSingle() fails loud if a user has >1 active
      // membership — matches the project's currentOrgId() convention.
      const { data, error } = await supabaseAdmin
        .from("organization_members")
        .select("organization_id, roles:role_id!inner(name, permissions)")
        .eq("user_id", userId)
        .eq("status", "active")
        .maybeSingle<MembershipRow>();

      if (error) {
        console.warn("[requirePermission] membership lookup failed", {
          userId,
          error: error.message,
        });
        throw new Response("Forbidden", { status: 403 });
      }
      if (!data?.roles) {
        throw new Response("Forbidden: no active role", { status: 403 });
      }

      const role = data.roles;
      const granted = Array.isArray(role.permissions)
        ? (role.permissions as string[])
        : [];
      const isSuper = role.name === "Super Admin" || granted.includes("all");
      const ok = isSuper || permissions.some((p) => granted.includes(p));

      if (!ok) {
        console.warn("[requirePermission] missing permission", {
          userId,
          required: permissions,
          has: granted,
        });
        throw new Response("Forbidden: missing permission", { status: 403 });
      }

      return next({
        context: {
          organizationId: data.organization_id,
          permissions: granted,
        },
      });
    });
}
