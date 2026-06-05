CREATE OR REPLACE FUNCTION public.recalculate_lead_score(_case_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _deal public.deals;
  _contact public.contacts;
  _profile_id uuid;
  _rule public.scoring_rules;
  _total int := 0;
  _matched jsonb := '[]'::jsonb;
  _label public.score_label;
  _best_per_field jsonb := '{}'::jsonb;
  _key text;
  _entry jsonb;
BEGIN
  SELECT * INTO _deal FROM public.deals WHERE id = _case_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT * INTO _contact FROM public.contacts WHERE id = _deal.contact_id;

  SELECT scoring_profile_id INTO _profile_id FROM public.lead_sources WHERE id = _deal.lead_source_id;
  IF _profile_id IS NULL THEN
    SELECT id INTO _profile_id FROM public.scoring_profiles
      WHERE organization_id = _deal.organization_id AND is_active = true
      ORDER BY created_at LIMIT 1;
  END IF;
  IF _profile_id IS NULL THEN RETURN 0; END IF;

  -- Pass 1: For each field, find the single highest-points matching rule.
  -- This prevents threshold-stacking (e.g. debt_amount >=5k, >=20k, >=50k all matching).
  FOR _rule IN
    SELECT * FROM public.scoring_rules
    WHERE scoring_profile_id = _profile_id AND is_active = true
    ORDER BY priority DESC, created_at
  LOOP
    IF public.evaluate_scoring_rule(_rule, _deal, _contact) THEN
      _key := COALESCE(_rule.field_name, _rule.id::text);
      IF NOT (_best_per_field ? _key)
         OR _rule.points > ((_best_per_field -> _key ->> 'points')::int)
      THEN
        _best_per_field := _best_per_field || jsonb_build_object(_key, jsonb_build_object(
          'rule_id', _rule.id,
          'name', _rule.name,
          'points', _rule.points,
          'field', _rule.field_name,
          'operator', _rule.operator,
          'value', _rule.value
        ));
      END IF;
    END IF;
  END LOOP;

  -- Pass 2: sum the survivors and emit score events.
  FOR _key, _entry IN SELECT * FROM jsonb_each(_best_per_field) LOOP
    _total := _total + (_entry ->> 'points')::int;
    _matched := _matched || jsonb_build_object(
      'rule_id', _entry ->> 'rule_id',
      'name', _entry ->> 'name',
      'points', (_entry ->> 'points')::int
    );
    INSERT INTO public.score_events(organization_id, case_id, scoring_rule_id, points_delta, reason, metadata)
    VALUES (_deal.organization_id, _case_id, (_entry ->> 'rule_id')::uuid, (_entry ->> 'points')::int, _entry ->> 'name',
            jsonb_build_object('field', _entry ->> 'field', 'operator', _entry ->> 'operator', 'value', _entry -> 'value'));
  END LOOP;

  _label := CASE
    WHEN _total >= 80 THEN 'critical'::public.score_label
    WHEN _total >= 50 THEN 'hot'::public.score_label
    WHEN _total >= 25 THEN 'warm'::public.score_label
    ELSE 'cold'::public.score_label
  END;

  UPDATE public.deals
  SET lead_score = _total,
      lead_score_label = _label,
      lead_score_updated_at = now(),
      score_explanation = jsonb_build_object('total', _total, 'profile_id', _profile_id, 'matched', _matched)
  WHERE id = _case_id;

  RETURN _total;
END $$;

-- Recalculate all existing deals to apply the new logic.
DO $$
DECLARE _id uuid;
BEGIN
  FOR _id IN SELECT id FROM public.deals LOOP
    PERFORM public.recalculate_lead_score(_id);
  END LOOP;
END $$;