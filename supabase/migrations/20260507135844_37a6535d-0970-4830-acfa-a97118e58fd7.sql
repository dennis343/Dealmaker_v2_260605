-- ============= EMIT EVENT FUNCTION =============
CREATE OR REPLACE FUNCTION public.emit_event(
  _organization_id uuid,
  _event_type text,
  _payload jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _count integer := 0;
  _ep record;
BEGIN
  FOR _ep IN
    SELECT id FROM public.webhook_endpoints
    WHERE organization_id = _organization_id
      AND is_active = true
      AND (subscribed_events ? _event_type OR subscribed_events ? '*')
  LOOP
    INSERT INTO public.webhook_deliveries(
      organization_id, webhook_endpoint_id, event_type, payload, status, next_retry_at
    ) VALUES (
      _organization_id, _ep.id, _event_type, _payload, 'pending', now()
    );
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END $$;

REVOKE ALL ON FUNCTION public.emit_event(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

-- ============= DEAL TRIGGERS =============
CREATE OR REPLACE FUNCTION public.trg_deal_emit_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _payload jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    _payload := jsonb_build_object(
      'event','lead.created',
      'deal_id', NEW.id,
      'organization_id', NEW.organization_id,
      'contact_id', NEW.contact_id,
      'title', NEW.title,
      'stage_id', NEW.stage_id,
      'lead_score', NEW.lead_score,
      'lead_score_label', NEW.lead_score_label,
      'created_at', NEW.created_at
    );
    PERFORM public.emit_event(NEW.organization_id, 'lead.created', _payload);
  ELSIF TG_OP = 'UPDATE' AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    _payload := jsonb_build_object(
      'event','lead.stage_changed',
      'deal_id', NEW.id,
      'organization_id', NEW.organization_id,
      'old_stage_id', OLD.stage_id,
      'new_stage_id', NEW.stage_id,
      'lead_score', NEW.lead_score,
      'lead_score_label', NEW.lead_score_label
    );
    PERFORM public.emit_event(NEW.organization_id, 'lead.stage_changed', _payload);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_deals_emit ON public.deals;
CREATE TRIGGER trg_deals_emit
AFTER INSERT OR UPDATE ON public.deals
FOR EACH ROW EXECUTE FUNCTION public.trg_deal_emit_events();

-- ============= API KEY VERIFY =============
CREATE OR REPLACE FUNCTION public.verify_api_key(_key text)
RETURNS TABLE (api_client_id uuid, organization_id uuid, scopes jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  _hash text;
BEGIN
  IF _key IS NULL OR length(_key) < 16 THEN RETURN; END IF;
  _hash := encode(digest(_key, 'sha256'), 'hex');
  RETURN QUERY
    SELECT c.id, c.organization_id, c.scopes
    FROM public.api_clients c
    WHERE c.api_key_hash = _hash
      AND c.is_active = true
      AND c.revoked_at IS NULL
    LIMIT 1;
END $$;

REVOKE ALL ON FUNCTION public.verify_api_key(text) FROM PUBLIC, anon, authenticated;

-- ============= MODULE STATUS SEEDS =============
INSERT INTO public.module_status (organization_id, module_key, module_name, enabled, status)
SELECT o.id, 'inbound_api', 'Inbound API', true, 'unknown'
FROM public.organizations o
WHERE NOT EXISTS (SELECT 1 FROM public.module_status m WHERE m.organization_id=o.id AND m.module_key='inbound_api');

INSERT INTO public.module_status (organization_id, module_key, module_name, enabled, status)
SELECT o.id, 'outbound_webhooks', 'Outbound Webhooks', true, 'unknown'
FROM public.organizations o
WHERE NOT EXISTS (SELECT 1 FROM public.module_status m WHERE m.organization_id=o.id AND m.module_key='outbound_webhooks');

-- ============= VERSION 0.307 =============
DO $$ DECLARE v_id uuid; BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.app_versions WHERE version='0.307') THEN
    INSERT INTO public.app_versions(version, summary)
      VALUES ('0.307','Phase 6: Inbound/Outbound Webhooks') RETURNING id INTO v_id;
    INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
      (v_id,'feature','Inbound Lead-API','Externe Quellen können per API-Key Leads pushen (POST /api/public/inbound-lead).',1),
      (v_id,'feature','Outbound Webhooks','Lead-Ereignisse (lead.created, lead.stage_changed) werden an konfigurierte Endpunkte versendet.',2),
      (v_id,'security','Signierte Webhooks','Outbound-Aufrufe tragen HMAC-SHA256 Signatur und prüfbares Timestamp-Header.',3),
      (v_id,'security','API-Keys nur als Hash','Inbound-API-Schlüssel werden ausschließlich als SHA-256-Hash gespeichert, Klartext ist nur einmalig sichtbar.',4),
      (v_id,'feature','Admin API & Webhooks','Verwaltung, Test und Delivery-Log direkt im Admin-Bereich.',5);
  END IF;
END $$;