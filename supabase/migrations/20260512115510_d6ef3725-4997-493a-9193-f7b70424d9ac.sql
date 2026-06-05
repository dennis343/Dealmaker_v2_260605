-- Interne Trigger-Funktionen dürfen nicht direkt ausgeführt werden
REVOKE ALL ON FUNCTION public.lock_demo_user_role() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_self_role_change() FROM PUBLIC, anon, authenticated;