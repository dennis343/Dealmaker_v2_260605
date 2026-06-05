-- 1) Aggregate: open pipeline value, RLS-scoped to caller via is_org_member
CREATE OR REPLACE FUNCTION public.get_open_pipeline_value(_org_id uuid)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v numeric;
BEGIN
  IF NOT public.is_org_member(_org_id) THEN
    RETURN 0;
  END IF;
  SELECT COALESCE(SUM(COALESCE(debt_amount, 0)), 0) INTO v
  FROM public.deals
  WHERE organization_id = _org_id
    AND status = 'open'
    AND deleted_at IS NULL;
  RETURN v;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_open_pipeline_value(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_open_pipeline_value(uuid) TO authenticated;

-- 2) Batch recalculation of all lead scores for an organization
CREATE OR REPLACE FUNCTION public.recalculate_org_lead_scores(_org_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  IF NOT public.has_permission('manage_scoring', _org_id) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  FOR r IN
    SELECT id FROM public.deals
    WHERE organization_id = _org_id AND deleted_at IS NULL
  LOOP
    BEGIN
      PERFORM public.recalculate_lead_score(r.id);
      n := n + 1;
    EXCEPTION WHEN OTHERS THEN
      -- skip silently per-row, return successful count
      NULL;
    END;
  END LOOP;
  RETURN n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.recalculate_org_lead_scores(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_org_lead_scores(uuid) TO authenticated;