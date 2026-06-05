CREATE OR REPLACE FUNCTION public.trg_deal_won_enqueue_gconv()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _tp record;
BEGIN
  IF NEW.won_at IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.won_at IS NOT NULL THEN RETURN NEW; END IF;

  SELECT gclid, gbraid, wbraid
    INTO _tp
  FROM public.analytics_lead_touchpoints
  WHERE deal_id = NEW.id
    AND (gclid IS NOT NULL OR gbraid IS NOT NULL OR wbraid IS NOT NULL)
  ORDER BY occurred_at DESC NULLS LAST
  LIMIT 1;

  IF _tp IS NULL THEN RETURN NEW; END IF;

  INSERT INTO public.analytics_google_conversion_queue
    (organization_id, deal_id, gclid, gbraid, wbraid,
     conversion_name, conversion_time, conversion_value, status)
  VALUES
    (NEW.organization_id, NEW.id, _tp.gclid, _tp.gbraid, _tp.wbraid,
     'LeadWon', NEW.won_at, NEW.debt_amount, 'pending');

  RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.trg_deal_won_enqueue_gconv() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_deals_won_gconv ON public.deals;
CREATE TRIGGER trg_deals_won_gconv
AFTER INSERT OR UPDATE OF won_at ON public.deals
FOR EACH ROW EXECUTE FUNCTION public.trg_deal_won_enqueue_gconv();