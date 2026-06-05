
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS seat_limit_override integer;

CREATE OR REPLACE FUNCTION public.org_plan_seat_limit(_plan plan_tier)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _plan
    WHEN 'starter'    THEN 1
    WHEN 'pro'        THEN 7
    WHEN 'scale'      THEN 25
    WHEN 'enterprise' THEN 999
    ELSE 1
  END
$$;

CREATE OR REPLACE FUNCTION public.org_seat_limit(_org_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(o.seat_limit_override, public.org_plan_seat_limit(o.current_plan))
  FROM public.organizations o WHERE o.id = _org_id
$$;

CREATE OR REPLACE FUNCTION public.org_seats_used(_org_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int
  FROM public.organization_members m
  LEFT JOIN public.roles r ON r.id = m.role_id
  WHERE m.organization_id = _org_id
    AND m.status = 'active'
    AND (r.name IS NULL OR r.name <> 'Free User')
$$;

CREATE OR REPLACE FUNCTION public.org_seats_available(_org_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST(public.org_seat_limit(_org_id) - public.org_seats_used(_org_id), 0)
$$;

REVOKE EXECUTE ON FUNCTION public.org_plan_seat_limit(plan_tier) FROM anon;
REVOKE EXECUTE ON FUNCTION public.org_seat_limit(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.org_seats_used(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.org_seats_available(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.org_seat_limit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.org_seats_used(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.org_seats_available(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_org_seat_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _role_name text;
  _used int;
  _limit int;
BEGIN
  IF NEW.status <> 'active' OR NEW.role_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT name INTO _role_name FROM public.roles WHERE id = NEW.role_id;
  IF _role_name = 'Free User' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'active' AND OLD.role_id IS NOT NULL THEN
    DECLARE _old_role text;
    BEGIN
      SELECT name INTO _old_role FROM public.roles WHERE id = OLD.role_id;
      IF _old_role IS DISTINCT FROM 'Free User' THEN
        RETURN NEW; -- already counts, no change
      END IF;
    END;
  END IF;
  SELECT public.org_seats_used(NEW.organization_id),
         public.org_seat_limit(NEW.organization_id)
    INTO _used, _limit;
  IF _used >= _limit THEN
    RAISE EXCEPTION 'seat_limit_reached: %/% Lizenzen belegt. Tarif anheben oder Free User vergeben.', _used, _limit
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_enforce_seat_limit ON public.organization_members;
CREATE TRIGGER trg_enforce_seat_limit
  BEFORE INSERT OR UPDATE OF role_id, status ON public.organization_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_org_seat_limit();

INSERT INTO public.roles (organization_id, name, description, permissions)
SELECT o.id, 'Free User',
  'Lese-Zugriff auf Fälle des Eigenunternehmens. Keine Bearbeitung, keine Aktionen, kein Export.',
  '["view_dashboard", "view_all_leads", "view_notes"]'::jsonb
FROM public.organizations o
WHERE NOT EXISTS (
  SELECT 1 FROM public.roles r WHERE r.organization_id = o.id AND r.name = 'Free User'
);
