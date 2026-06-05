
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS pre_trial_plan public.plan_tier,
  ADD COLUMN IF NOT EXISTS pre_trial_seat_limit_override integer,
  ADD COLUMN IF NOT EXISTS trial_card_holder text,
  ADD COLUMN IF NOT EXISTS trial_card_brand text,
  ADD COLUMN IF NOT EXISTS trial_card_last4 text,
  ADD COLUMN IF NOT EXISTS trial_card_exp text;

CREATE OR REPLACE FUNCTION public.org_is_in_trial(_org_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = _org_id
      AND o.trial_started_at IS NOT NULL
      AND o.trial_ends_at IS NOT NULL
      AND o.trial_ends_at > now()
      AND o.pre_trial_plan IS NOT NULL
  )
$$;
GRANT EXECUTE ON FUNCTION public.org_is_in_trial(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.org_is_in_trial(uuid) FROM anon;

CREATE OR REPLACE FUNCTION public.start_scale_trial(
  _org_id uuid,
  _card_holder text,
  _card_brand text,
  _card_last4 text,
  _card_exp text
) RETURNS public.organizations LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _org public.organizations%rowtype;
BEGIN
  IF NOT (public.has_permission('manage_organization', _org_id)
          OR public.has_permission('all', _org_id)) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF _card_holder IS NULL OR length(trim(_card_holder)) = 0
     OR _card_last4 IS NULL OR _card_last4 !~ '^\d{4}$'
     OR _card_exp IS NULL OR _card_exp !~ '^(0[1-9]|1[0-2])\/\d{2}$'
     OR _card_brand IS NULL OR length(trim(_card_brand)) = 0 THEN
    RAISE EXCEPTION 'invalid_card' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO _org FROM public.organizations WHERE id = _org_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'org_not_found';
  END IF;
  IF _org.trial_started_at IS NOT NULL THEN
    RAISE EXCEPTION 'trial_already_used' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.organizations SET
    pre_trial_plan = current_plan,
    pre_trial_seat_limit_override = seat_limit_override,
    current_plan = 'scale'::plan_tier,
    seat_limit_override = 5,
    trial_started_at = now(),
    trial_ends_at = now() + interval '7 days',
    trial_card_holder = trim(_card_holder),
    trial_card_brand = trim(_card_brand),
    trial_card_last4 = _card_last4,
    trial_card_exp = _card_exp
  WHERE id = _org_id
  RETURNING * INTO _org;
  RETURN _org;
END $$;
GRANT EXECUTE ON FUNCTION public.start_scale_trial(uuid, text, text, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.start_scale_trial(uuid, text, text, text, text) FROM anon;

CREATE OR REPLACE FUNCTION public.expire_scale_trial_if_due(_org_id uuid)
RETURNS public.organizations LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _org public.organizations%rowtype;
BEGIN
  SELECT * INTO _org FROM public.organizations WHERE id = _org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF _org.trial_started_at IS NOT NULL
     AND _org.trial_ends_at IS NOT NULL
     AND _org.trial_ends_at <= now()
     AND _org.pre_trial_plan IS NOT NULL THEN
    UPDATE public.organizations SET
      current_plan = pre_trial_plan,
      seat_limit_override = pre_trial_seat_limit_override,
      pre_trial_plan = NULL,
      pre_trial_seat_limit_override = NULL
      -- trial_started_at / trial_ends_at bleiben als Historie erhalten
    WHERE id = _org_id
    RETURNING * INTO _org;
  END IF;
  RETURN _org;
END $$;
GRANT EXECUTE ON FUNCTION public.expire_scale_trial_if_due(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.expire_scale_trial_if_due(uuid) FROM anon;
