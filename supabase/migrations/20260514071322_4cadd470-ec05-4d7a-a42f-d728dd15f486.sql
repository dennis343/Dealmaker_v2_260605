-- P4 tech-debt: linter cleanup for SECURITY DEFINER + search_path

-- 1. Mutable search_path
ALTER FUNCTION public.prevent_self_role_change() SET search_path = public;

-- 2. Trigger / internal functions: revoke from all callers
REVOKE EXECUTE ON FUNCTION public.seed_demo_user_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.lock_demo_user_role() FROM PUBLIC, anon, authenticated;

-- 3. has_active_subscription: only signed-in users, not anon/PUBLIC
REVOKE EXECUTE ON FUNCTION public.has_active_subscription(uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.has_active_subscription(uuid, text) TO authenticated;