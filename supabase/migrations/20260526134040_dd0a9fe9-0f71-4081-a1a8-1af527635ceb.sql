-- 1) Doppelten Trigger entfernen — wir behalten den ausführlicheren neuen Trigger.
DROP TRIGGER IF EXISTS deals_emit_lead_created ON public.deals;
DROP FUNCTION IF EXISTS public.trg_deal_emit_lead_created();

-- 2) Haupt-Trigger mit angereicherten Payloads neu definieren.
CREATE OR REPLACE FUNCTION public.trg_deal_emit_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _payload jsonb;
  _contact public.contacts;
  _stage_name text;
  _stage_pipeline_id uuid;
  _pipeline_name text;
  _old_stage_name text;
  _old_pipeline_name text;
  _lead_source_name text;
  _organization_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO _contact FROM public.contacts WHERE id = NEW.contact_id;
    SELECT ps.name, ps.pipeline_id INTO _stage_name, _stage_pipeline_id
      FROM public.pipeline_stages ps WHERE ps.id = NEW.stage_id;
    SELECT p.name INTO _pipeline_name
      FROM public.pipelines p WHERE p.id = _stage_pipeline_id;
    SELECT name INTO _lead_source_name FROM public.lead_sources WHERE id = NEW.lead_source_id;
    SELECT name INTO _organization_name FROM public.organizations WHERE id = NEW.organization_id;

    _payload := jsonb_build_object(
      'event','lead.created',
      'deal_id', NEW.id,
      'title', NEW.title,
      'created_at', NEW.created_at,
      'lead_score', NEW.lead_score,
      'lead_score_label', NEW.lead_score_label,
      'debt_amount', NEW.debt_amount,
      'debt_country', NEW.debt_country,
      'urgency_level', NEW.urgency_level,
      'organization', jsonb_build_object(
        'id', NEW.organization_id,
        'name', _organization_name
      ),
      'stage', jsonb_build_object(
        'id', NEW.stage_id,
        'name', _stage_name,
        'pipeline_id', _stage_pipeline_id,
        'pipeline_name', _pipeline_name
      ),
      'lead_source', CASE WHEN NEW.lead_source_id IS NOT NULL THEN jsonb_build_object(
        'id', NEW.lead_source_id,
        'name', _lead_source_name
      ) ELSE NULL END,
      'contact', CASE WHEN _contact.id IS NOT NULL THEN jsonb_build_object(
        'id', _contact.id,
        'full_name', _contact.full_name,
        'first_name', _contact.first_name,
        'last_name', _contact.last_name,
        'email', _contact.email,
        'phone', _contact.phone,
        'country', _contact.country
      ) ELSE NULL END
    );
    PERFORM public.emit_event(NEW.organization_id, 'lead.created', _payload);

  ELSIF TG_OP = 'UPDATE' AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    SELECT * INTO _contact FROM public.contacts WHERE id = NEW.contact_id;
    SELECT ps.name, ps.pipeline_id INTO _stage_name, _stage_pipeline_id
      FROM public.pipeline_stages ps WHERE ps.id = NEW.stage_id;
    SELECT p.name INTO _pipeline_name
      FROM public.pipelines p WHERE p.id = _stage_pipeline_id;
    SELECT ps.name, p.name INTO _old_stage_name, _old_pipeline_name
      FROM public.pipeline_stages ps
      LEFT JOIN public.pipelines p ON p.id = ps.pipeline_id
      WHERE ps.id = OLD.stage_id;
    SELECT name INTO _organization_name FROM public.organizations WHERE id = NEW.organization_id;

    _payload := jsonb_build_object(
      'event','lead.stage_changed',
      'deal_id', NEW.id,
      'title', NEW.title,
      'lead_score', NEW.lead_score,
      'lead_score_label', NEW.lead_score_label,
      'organization', jsonb_build_object(
        'id', NEW.organization_id,
        'name', _organization_name
      ),
      'old_stage', jsonb_build_object(
        'id', OLD.stage_id,
        'name', _old_stage_name,
        'pipeline_name', _old_pipeline_name
      ),
      'new_stage', jsonb_build_object(
        'id', NEW.stage_id,
        'name', _stage_name,
        'pipeline_id', _stage_pipeline_id,
        'pipeline_name', _pipeline_name
      ),
      'contact', CASE WHEN _contact.id IS NOT NULL THEN jsonb_build_object(
        'id', _contact.id,
        'full_name', _contact.full_name,
        'email', _contact.email,
        'phone', _contact.phone
      ) ELSE NULL END
    );
    PERFORM public.emit_event(NEW.organization_id, 'lead.stage_changed', _payload);
  END IF;
  RETURN NEW;
END $function$;

-- 3) Bugreporter-Eintrag schließen + Changelog
UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = COALESCE(admin_response,'') ||
      E'\n\nv0.672: Outbound-Webhook-Payloads enthalten jetzt sprechende Werte — Kontakt (Name, E-Mail, Telefon), Stage-Name + Pipeline-Name, Lead-Quelle und Organisations-Name. IDs bleiben für technische Mappings enthalten. Außerdem wurde ein doppelter lead.created-Trigger entfernt, der bisher zwei Events pro Anlage versendet hat. Bitte erneut testen.'
WHERE type = 'bug' AND title ILIKE '%Outbound Webhook%';

INSERT INTO public.app_versions(version, released_at, summary, headline)
VALUES ('0.672', now(), 'Outbound-Webhooks liefern jetzt sprechende Werte statt nur IDs.', 'Webhooks')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'improvement'::changelog_category, 'Outbound-Webhooks angereichert',
       'lead.created und lead.stage_changed enthalten jetzt Kontakt, Stage-Name, Pipeline-Name, Lead-Quelle und Organisations-Name. Doppelter lead.created-Trigger entfernt.', 0
FROM public.app_versions v WHERE v.version='0.672';