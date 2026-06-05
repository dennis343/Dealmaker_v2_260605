DO $$
BEGIN
  PERFORM cron.unschedule('dispatch-webhooks-every-minute');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'dispatch-webhooks-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://project--645eaa3d-2130-4c19-a15f-f150f6731a0d.lovable.app/api/public/webhook-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets
        WHERE name = 'email_queue_service_role_key'
        LIMIT 1
      )
    ),
    body := '{}'::jsonb
  );
  $$
);

CREATE OR REPLACE FUNCTION public.trg_deal_emit_lead_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  _contact public.contacts;
BEGIN
  SELECT * INTO _contact FROM public.contacts WHERE id = NEW.contact_id;
  PERFORM public.emit_event(
    NEW.organization_id,
    'lead.created',
    jsonb_build_object(
      'lead_id', NEW.id,
      'title', NEW.title,
      'pipeline_stage_id', NEW.pipeline_stage_id,
      'lead_source_id', NEW.lead_source_id,
      'debt_amount', NEW.debt_amount,
      'debt_country', NEW.debt_country,
      'urgency_level', NEW.urgency_level,
      'lead_score', NEW.lead_score,
      'lead_score_label', NEW.lead_score_label,
      'created_at', NEW.created_at,
      'contact', CASE WHEN _contact.id IS NOT NULL THEN jsonb_build_object(
        'id', _contact.id,
        'first_name', _contact.first_name,
        'last_name', _contact.last_name,
        'email', _contact.email,
        'phone', _contact.phone,
        'country', _contact.country
      ) ELSE NULL END
    )
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS deals_emit_lead_created ON public.deals;
CREATE TRIGGER deals_emit_lead_created
AFTER INSERT ON public.deals
FOR EACH ROW
EXECUTE FUNCTION public.trg_deal_emit_lead_created();