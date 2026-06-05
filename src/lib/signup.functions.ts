import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Called by the client right after a successful (e.g. Google OAuth) sign-in.
 * If the user has no active membership yet, we add a *pending* row to
 * organization_members so an admin can review and grant access.
 *
 * The auth.tsx loadMembership filters status='active' — pending users
 * therefore stay locked out of the app until an admin activates them.
 */
export const requestSignupAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const userId = context.userId as string;

    // Get auth user for email + name
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(userId);
    const email = (u.user?.email ?? "").toLowerCase();
    if (!email) return { status: "error" as const };

    const fullName =
      (u.user?.user_metadata?.full_name as string | undefined) ??
      (u.user?.user_metadata?.name as string | undefined) ??
      email.split("@")[0];

    // Ensure a profile row exists
    await supabaseAdmin.from("profiles").upsert({
      id: userId,
      email,
      full_name: fullName,
    } as any, { onConflict: "id" });

    // Already has any membership row? -> nothing to do (status decides access)
    const { data: existing } = await supabaseAdmin
      .from("organization_members")
      .select("id, status, user_id")
      .or(`user_id.eq.${userId},email.eq.${email}`)
      .limit(1)
      .maybeSingle();

    if (existing) {
      // Make sure user_id is linked even if admin only entered the email
      if (!existing.user_id) {
        await supabaseAdmin
          .from("organization_members")
          .update({ user_id: userId })
          .eq("id", existing.id);
      }
      return { status: existing.status as string };
    }

    // Pick the (single) organization
    const { data: org } = await supabaseAdmin
      .from("organizations")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!org) return { status: "error" as const };

    await supabaseAdmin.from("organization_members").insert({
      organization_id: org.id,
      user_id: userId,
      email,
      status: "pending",
      role_id: null,
    } as any);

    return { status: "pending" as const };
  });
