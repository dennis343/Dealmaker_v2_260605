REVOKE EXECUTE ON FUNCTION public.can_access_recording(uuid) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.current_org_id() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.is_org_member(uuid) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.has_permission(text) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.has_permission(text, uuid) FROM anon, authenticated, public;