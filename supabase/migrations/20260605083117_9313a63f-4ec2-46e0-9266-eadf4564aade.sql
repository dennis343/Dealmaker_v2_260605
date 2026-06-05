CREATE OR REPLACE FUNCTION public.prevent_self_role_permission_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_self boolean := false;
  v_is_super boolean := false;
BEGIN
  -- Service-Role / interne Aufrufe (kein auth.uid) dürfen alles.
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  -- Ändert sich wirklich etwas Sicherheitsrelevantes?
  IF NEW.permissions IS NOT DISTINCT FROM OLD.permissions
     AND NEW.is_system_role IS NOT DISTINCT FROM OLD.is_system_role THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.organization_members om
    WHERE om.user_id = v_uid
      AND om.role_id = NEW.id
  ) INTO v_is_self;

  IF NOT v_is_self THEN
    RETURN NEW;
  END IF;

  -- Super-Admin-Ausnahme: Mitglieder mit '*'/'all' in einer ANDEREN Rolle dürfen.
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    JOIN public.roles r ON r.id = om.role_id
    WHERE om.user_id = v_uid
      AND r.id <> NEW.id
      AND (
        r.permissions ? '*'
        OR r.permissions ? 'all'
        OR r.permissions ? 'manage_all'
      )
  ) INTO v_is_super;

  IF v_is_super THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'You cannot modify permissions or system-role flag of your own role'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS prevent_self_role_permission_change ON public.roles;
CREATE TRIGGER prevent_self_role_permission_change
  BEFORE UPDATE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_self_role_permission_change();