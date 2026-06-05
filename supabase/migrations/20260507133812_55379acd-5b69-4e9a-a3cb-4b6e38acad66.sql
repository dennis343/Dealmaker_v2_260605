
-- Phase 4: Lead Scoring engine
-- Scoring function that evaluates active rules against a deal+contact and returns score+label+breakdown

CREATE OR REPLACE FUNCTION public.evaluate_scoring_rule(_rule public.scoring_rules, _deal public.deals, _contact public.contacts)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  field_val jsonb;
  rule_val jsonb := _rule.value;
  op text := lower(coalesce(_rule.operator, 'eq'));
  fname text := _rule.field_name;
BEGIN
  IF fname IS NULL THEN RETURN false; END IF;

  -- Build field value from deal or contact
  field_val := CASE fname
    WHEN 'debt_amount' THEN to_jsonb(_deal.debt_amount)
    WHEN 'debt_country' THEN to_jsonb(_deal.debt_country)
    WHEN 'occasion' THEN to_jsonb(_deal.occasion)
    WHEN 'urgency_level' THEN to_jsonb(_deal.urgency_level::text)
    WHEN 'free_text_present' THEN to_jsonb(_deal.free_text IS NOT NULL AND length(_deal.free_text) > 20)
    WHEN 'call_attempt_count' THEN to_jsonb(_deal.call_attempt_count)
    WHEN 'reached_count' THEN to_jsonb(_deal.reached_count)
    WHEN 'appointment_count' THEN to_jsonb(_deal.appointment_count)
    WHEN 'no_show_count' THEN to_jsonb(_deal.no_show_count)
    WHEN 'age' THEN to_jsonb(_contact.age)
    WHEN 'country' THEN to_jsonb(_contact.country)
    WHEN 'utm_source' THEN to_jsonb(_contact.first_utm_source)
    WHEN 'utm_campaign' THEN to_jsonb(_contact.first_utm_campaign)
    WHEN 'has_email' THEN to_jsonb(_contact.email IS NOT NULL)
    WHEN 'has_phone' THEN to_jsonb(_contact.phone IS NOT NULL)
    ELSE 'null'::jsonb
  END;

  IF field_val IS NULL OR field_val = 'null'::jsonb THEN
    RETURN op = 'is_null';
  END IF;

  RETURN CASE op
    WHEN 'eq' THEN field_val = rule_val
    WHEN 'neq' THEN field_val <> rule_val
    WHEN 'gt' THEN (field_val::text)::numeric > (rule_val::text)::numeric
    WHEN 'gte' THEN (field_val::text)::numeric >= (rule_val::text)::numeric
    WHEN 'lt' THEN (field_val::text)::numeric < (rule_val::text)::numeric
    WHEN 'lte' THEN (field_val::text)::numeric <= (rule_val::text)::numeric
    WHEN 'in' THEN rule_val ? (field_val #>> '{}')
    WHEN 'contains' THEN position(lower(rule_val #>> '{}') in lower(field_val #>> '{}')) > 0
    WHEN 'is_true' THEN field_val = 'true'::jsonb
    WHEN 'is_false' THEN field_val = 'false'::jsonb
    WHEN 'is_not_null' THEN true
    ELSE false
  END;
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END $$;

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
BEGIN
  SELECT * INTO _deal FROM public.deals WHERE id = _case_id;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT * INTO _contact FROM public.contacts WHERE id = _deal.contact_id;

  -- Resolve scoring profile: from lead_source, else first active in org
  SELECT scoring_profile_id INTO _profile_id FROM public.lead_sources WHERE id = _deal.lead_source_id;
  IF _profile_id IS NULL THEN
    SELECT id INTO _profile_id FROM public.scoring_profiles
      WHERE organization_id = _deal.organization_id AND is_active = true
      ORDER BY created_at LIMIT 1;
  END IF;
  IF _profile_id IS NULL THEN RETURN 0; END IF;

  FOR _rule IN
    SELECT * FROM public.scoring_rules
    WHERE scoring_profile_id = _profile_id AND is_active = true
    ORDER BY priority DESC, created_at
  LOOP
    IF public.evaluate_scoring_rule(_rule, _deal, _contact) THEN
      _total := _total + _rule.points;
      _matched := _matched || jsonb_build_object(
        'rule_id', _rule.id,
        'name', _rule.name,
        'points', _rule.points
      );
      INSERT INTO public.score_events(organization_id, case_id, scoring_rule_id, points_delta, reason, metadata)
      VALUES (_deal.organization_id, _case_id, _rule.id, _rule.points, _rule.name,
              jsonb_build_object('field', _rule.field_name, 'operator', _rule.operator, 'value', _rule.value));
    END IF;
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

-- Trigger: recalc on deal insert and on relevant column updates
CREATE OR REPLACE FUNCTION public.deals_recalc_score_trg()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Avoid recursion when this trigger updates the same row
  IF TG_OP = 'UPDATE' AND NEW.lead_score IS DISTINCT FROM OLD.lead_score
     AND NEW.debt_amount IS NOT DISTINCT FROM OLD.debt_amount
     AND NEW.debt_country IS NOT DISTINCT FROM OLD.debt_country
     AND NEW.occasion IS NOT DISTINCT FROM OLD.occasion
     AND NEW.urgency_level IS NOT DISTINCT FROM OLD.urgency_level
     AND NEW.free_text IS NOT DISTINCT FROM OLD.free_text
     AND NEW.call_attempt_count IS NOT DISTINCT FROM OLD.call_attempt_count
     AND NEW.reached_count IS NOT DISTINCT FROM OLD.reached_count
     AND NEW.appointment_count IS NOT DISTINCT FROM OLD.appointment_count
     AND NEW.no_show_count IS NOT DISTINCT FROM OLD.no_show_count
     AND NEW.lead_source_id IS NOT DISTINCT FROM OLD.lead_source_id
     AND NEW.contact_id IS NOT DISTINCT FROM OLD.contact_id
  THEN
    RETURN NEW;
  END IF;
  PERFORM public.recalculate_lead_score(NEW.id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS deals_score_recalc ON public.deals;
CREATE TRIGGER deals_score_recalc
AFTER INSERT OR UPDATE OF debt_amount, debt_country, occasion, urgency_level, free_text,
  call_attempt_count, reached_count, appointment_count, no_show_count, lead_source_id, contact_id
ON public.deals
FOR EACH ROW EXECUTE FUNCTION public.deals_recalc_score_trg();

-- Allow score_events insert by definer function (it uses SECURITY DEFINER so it bypasses RLS)
-- Add a permissive policy in case anything else needs it
CREATE POLICY "se_insert_definer" ON public.score_events FOR INSERT WITH CHECK (false);

-- Seed default scoring profile + rules for verbracken org if not exists
DO $$
DECLARE _org uuid; _profile uuid;
BEGIN
  SELECT id INTO _org FROM public.organizations WHERE slug='verbracken' LIMIT 1;
  IF _org IS NULL THEN RETURN; END IF;

  SELECT id INTO _profile FROM public.scoring_profiles
    WHERE organization_id = _org AND name = 'Standard Verbracken' LIMIT 1;
  IF _profile IS NULL THEN
    INSERT INTO public.scoring_profiles(organization_id, name, description, is_active)
    VALUES (_org, 'Standard Verbracken', 'Standard-Bewertung für IB-Anlassdienst-Leads', true)
    RETURNING id INTO _profile;

    INSERT INTO public.scoring_rules(organization_id, scoring_profile_id, name, description, field_name, operator, value, points, priority) VALUES
      (_org, _profile, 'Schulden ≥ 50.000 €', 'Hoher Schuldenbetrag', 'debt_amount', 'gte', '50000'::jsonb, 25, 100),
      (_org, _profile, 'Schulden ≥ 20.000 €', 'Mittlerer Schuldenbetrag', 'debt_amount', 'gte', '20000'::jsonb, 15, 90),
      (_org, _profile, 'Schulden ≥ 5.000 €', 'Mindestschwelle', 'debt_amount', 'gte', '5000'::jsonb, 5, 80),
      (_org, _profile, 'Land Deutschland', 'Primärer Markt', 'debt_country', 'eq', '"DE"'::jsonb, 10, 70),
      (_org, _profile, 'Land Österreich', 'Sekundärmarkt', 'debt_country', 'eq', '"AT"'::jsonb, 8, 70),
      (_org, _profile, 'Hohe Dringlichkeit', 'Akuter Handlungsbedarf', 'urgency_level', 'eq', '"high"'::jsonb, 20, 60),
      (_org, _profile, 'Kritische Dringlichkeit', 'Pfändung/Insolvenz unmittelbar', 'urgency_level', 'eq', '"critical"'::jsonb, 30, 60),
      (_org, _profile, 'Erreichbarkeit ≥ 1', 'Bereits erreicht', 'reached_count', 'gte', '1'::jsonb, 10, 50),
      (_org, _profile, 'Termin vereinbart', 'Mind. 1 Termin', 'appointment_count', 'gte', '1'::jsonb, 25, 50),
      (_org, _profile, 'No-Show-Penalty', 'Hat Termin verpasst', 'no_show_count', 'gte', '1'::jsonb, -15, 40),
      (_org, _profile, 'Telefon vorhanden', 'Kontakt erreichbar', 'has_phone', 'is_true', 'true'::jsonb, 5, 30),
      (_org, _profile, 'E-Mail vorhanden', '', 'has_email', 'is_true', 'true'::jsonb, 3, 30),
      (_org, _profile, 'Freitext ausführlich', '> 20 Zeichen Anliegen', 'free_text_present', 'is_true', 'true'::jsonb, 5, 20),
      (_org, _profile, 'Anlass: Restschuldbefreiung', '', 'occasion', 'contains', '"Restschuldbefreiung"'::jsonb, 8, 20);
  END IF;
END $$;
