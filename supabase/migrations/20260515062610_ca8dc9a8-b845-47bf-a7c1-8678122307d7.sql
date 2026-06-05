
CREATE OR REPLACE FUNCTION public.assert_org_permission(
  _user_id uuid,
  _org_id uuid,
  _perm text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ok boolean;
BEGIN
  IF _user_id IS NULL OR _org_id IS NULL THEN
    RETURN false;
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members m
    LEFT JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = _user_id
      AND m.organization_id = _org_id
      AND m.status = 'active'
      AND (
        _perm IS NULL
        OR r.permissions ? _perm
        OR r.permissions ? 'all'
        OR r.name = 'Super Admin'
      )
  ) INTO _ok;
  RETURN _ok;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assert_org_permission(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
