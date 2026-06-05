REVOKE EXECUTE ON FUNCTION public.has_permission(text, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_permission(text)       FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_org_member(uuid)        FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_org_id()           FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_permission(text)       TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid)        TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_org_id()           TO authenticated, service_role;