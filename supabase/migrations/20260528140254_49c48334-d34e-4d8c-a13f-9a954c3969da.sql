
-- 1) task_status: fehlende Werte ergänzen
ALTER TYPE public.task_status ADD VALUE IF NOT EXISTS 'in_progress';
ALTER TYPE public.task_status ADD VALUE IF NOT EXISTS 'cancelled';

-- 2) lead.created Payload um Notizen + country-Alias erweitern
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
  _notes text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO _contact FROM public.contacts WHERE id = NEW.contact_id;
    SELECT ps.name, ps.pipeline_id INTO _stage_name, _stage_pipeline_id
      FROM public.pipeline_stages ps WHERE ps.id = NEW.stage_id;
    SELECT p.name INTO _pipeline_name FROM public.pipelines p WHERE p.id = _stage_pipeline_id;
    SELECT name INTO _lead_source_name FROM public.lead_sources WHERE id = NEW.lead_source_id;
    SELECT name INTO _organization_name FROM public.organizations WHERE id = NEW.organization_id;

    _notes := NULLIF(btrim(concat_ws(E'\n\n',
      NULLIF(NEW.free_text,''),
      NULLIF(NEW.case_summary,''),
      NULLIF(NEW.occasion,''),
      NULLIF(NEW.subject,'')
    )),'');

    _payload := jsonb_build_object(
      'event','lead.created',
      'deal_id', NEW.id,
      'title', NEW.title,
      'created_at', NEW.created_at,
      'lead_score', NEW.lead_score,
      'lead_score_label', NEW.lead_score_label,
      'debt_amount', NEW.debt_amount,
      'debt_country', NEW.debt_country,
      'country', COALESCE(NEW.debt_country, _contact.country),
      'urgency_level', NEW.urgency_level,
      'occasion', NEW.occasion,
      'subject', NEW.subject,
      'free_text', NEW.free_text,
      'case_summary', NEW.case_summary,
      'notes', _notes,
      'organization', jsonb_build_object('id', NEW.organization_id, 'name', _organization_name),
      'stage', jsonb_build_object('id', NEW.stage_id, 'name', _stage_name, 'pipeline_id', _stage_pipeline_id, 'pipeline_name', _pipeline_name),
      'lead_source', CASE WHEN NEW.lead_source_id IS NOT NULL THEN jsonb_build_object('id', NEW.lead_source_id, 'name', _lead_source_name) ELSE NULL END,
      'contact', CASE WHEN _contact.id IS NOT NULL THEN jsonb_build_object(
        'id', _contact.id, 'full_name', _contact.full_name, 'first_name', _contact.first_name,
        'last_name', _contact.last_name, 'email', _contact.email, 'phone', _contact.phone,
        'country', _contact.country
      ) ELSE NULL END
    );
    PERFORM public.emit_event(NEW.organization_id, 'lead.created', _payload);

  ELSIF TG_OP = 'UPDATE' AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    SELECT * INTO _contact FROM public.contacts WHERE id = NEW.contact_id;
    SELECT ps.name, ps.pipeline_id INTO _stage_name, _stage_pipeline_id
      FROM public.pipeline_stages ps WHERE ps.id = NEW.stage_id;
    SELECT p.name INTO _pipeline_name FROM public.pipelines p WHERE p.id = _stage_pipeline_id;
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
      'organization', jsonb_build_object('id', NEW.organization_id, 'name', _organization_name),
      'old_stage', jsonb_build_object('id', OLD.stage_id, 'name', _old_stage_name, 'pipeline_name', _old_pipeline_name),
      'new_stage', jsonb_build_object('id', NEW.stage_id, 'name', _stage_name, 'pipeline_id', _stage_pipeline_id, 'pipeline_name', _pipeline_name),
      'contact', CASE WHEN _contact.id IS NOT NULL THEN jsonb_build_object(
        'id', _contact.id, 'full_name', _contact.full_name, 'email', _contact.email, 'phone', _contact.phone
      ) ELSE NULL END
    );
    PERFORM public.emit_event(NEW.organization_id, 'lead.stage_changed', _payload);
  END IF;
  RETURN NEW;
END $function$;

-- 3) Bugreport-Antworten aktualisieren
UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'v0.689: Status-Werte „In Arbeit" und „Abgebrochen" sind jetzt in der Datenbank ergänzt. Das Status-Menü lässt sich wieder ohne Fehler speichern. Bitte erneut prüfen.'
WHERE id = '7fa8e9b2-14bb-42b8-9178-887e01e92dde';

UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'v0.689: Filter „Nur meine Aufgaben" zeigt jetzt ausschließlich Aufgaben, bei denen Du als „Zuständig" eingetragen bist. Beim Wechsel der Zuständigkeit verschwindet die Aufgabe sofort aus Deiner Liste. Bitte erneut testen.'
WHERE id = '56e58b80-bb05-4e7a-a710-b47a630cab44';

UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'v0.689: Lead-Webhooks enthalten jetzt zusätzlich „country" (Land der Schulden mit Fallback auf Kontaktland) sowie alle Notiz-Felder des Leads — „notes" (aggregiert) sowie einzeln „free_text", „case_summary", „occasion", „subject". Bitte einen neuen Test-Lead anlegen und den eingehenden Payload prüfen.'
WHERE id = 'a66f8ef6-fc62-418e-be3a-a24d1d3958ff';

UPDATE public.feedback_items
SET admin_response = 'Hinweis: Der Fehler „redirect_uri_mismatch" kommt direkt von Google und bedeutet, dass die Callback-URL der App in der Google Cloud Console des OAuth-Clients nicht hinterlegt ist. Bitte in der Google Cloud Console unter „APIs & Dienste → Anmeldedaten → OAuth 2.0-Client-IDs" beide Redirect-URIs ergänzen:  https://pvb.eskalator.app/api/video-oauth/google-meet-callback und https://pvb.eskalator.app/api/google-oauth/callback. Anschließend neu verbinden. Wenn die App produktiv genutzt wird, muss der OAuth-Client zusätzlich auf „In Produktion" gesetzt sein.'
WHERE id IN ('9050e1ab-87fb-4205-b9e5-5ba091a8fd31','c710457e-e370-4bf4-8b5c-af135f928e07');

UPDATE public.feedback_items
SET admin_response = 'Hinweis: Zoom OAuth ist nicht durch die App allein nutzbar — es braucht zwingend einen eigenen Zoom-OAuth-App-Eintrag im Zoom Marketplace. Bitte unter https://marketplace.zoom.us eine OAuth-App anlegen, Redirect-URI https://pvb.eskalator.app/api/video-oauth/zoom-callback hinterlegen und uns die Client-ID + Secret als Org-Secret übermitteln (ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET). Danach lässt sich Zoom verbinden.'
WHERE id = '244c73a8-b873-4ddc-b84b-4d1cdd5eda28';

UPDATE public.feedback_items
SET admin_response = 'Hinweis: Placetel bietet aktuell keine offizielle „Click-to-Call"-API ohne SIP. Wir empfehlen daher den vorgesehenen Weg: jeder Nutzer hinterlegt unter „Mein Profil → Verbindungen → Telefonie" seine eigene SIP-UID bzw. Endgeräte-Nummer. Der PowerDialer löst den Anruf dann gezielt auf dem Gerät dieses Nutzers aus. Eine zentrale „Standard-SIP-UID" wird damit überflüssig. Wenn das so umgesetzt werden soll, bitte kurz bestätigen — wir bauen das Eingabefeld in das Profil ein.'
WHERE id IN ('3d0287ce-8c83-4a08-a8f9-720e5ec5beb4','923c7fe8-753e-4131-9b43-d3c0ca7ba3a7');

-- 4) Version + Changelog
INSERT INTO public.app_versions(version, released_at, summary, headline)
VALUES ('0.689', now(), 'Aufgaben-Status & Lead-Webhooks: Bugfixes und angereicherte Payloads.', 'Bugfixes')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category,
       'Aufgaben-Status „In Arbeit" speicherbar',
       'Die Enum-Werte „in_progress" und „cancelled" waren in der Datenbank nicht vorhanden — Statuswechsel scheiterten mit Enum-Fehler. Beide Werte sind jetzt ergänzt.', 0
FROM public.app_versions v WHERE v.version='0.689'
ON CONFLICT DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category,
       'Filter „Nur meine Aufgaben" korrigiert',
       'Beim Wechsel der Zuständigkeit blieb die Aufgabe sichtbar, weil zusätzlich nach Ersteller gefiltert wurde. Filter zeigt jetzt ausschließlich Aufgaben mit Dir als Zuständig.', 1
FROM public.app_versions v WHERE v.version='0.689'
ON CONFLICT DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'improvement'::changelog_category,
       'Lead-Webhooks mit Notizen und country',
       'lead.created liefert jetzt notes (aggregiert), die Einzelfelder free_text/case_summary/occasion/subject sowie country als Alias für debt_country mit Fallback auf das Kontaktland.', 2
FROM public.app_versions v WHERE v.version='0.689'
ON CONFLICT DO NOTHING;
