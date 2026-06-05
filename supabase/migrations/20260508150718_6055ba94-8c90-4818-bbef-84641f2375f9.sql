
-- 1) Fix mutable search_path
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$function$;

-- 2) Revoke anon EXECUTE on internal/admin SECURITY DEFINER helpers
REVOKE EXECUTE ON FUNCTION public.create_default_recording_policy() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.refresh_module_status(uuid) FROM PUBLIC, anon;

-- 3) Telephony webhook event audit table (replay protection + troubleshooting)
CREATE TABLE IF NOT EXISTS public.telephony_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  provider text NOT NULL,
  event_id text,
  event_type text,
  provider_call_id text,
  signature_method text,
  signature_valid boolean NOT NULL,
  http_status integer NOT NULL,
  error_message text,
  source_ip inet,
  user_agent text,
  request_headers jsonb,
  payload jsonb,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_twe_org_received ON public.telephony_webhook_events(organization_id, received_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_twe_org_provider_eventid
  ON public.telephony_webhook_events(organization_id, provider, event_id)
  WHERE event_id IS NOT NULL;

ALTER TABLE public.telephony_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY twe_select ON public.telephony_webhook_events
  FOR SELECT USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));

-- 4) Allow admins to view telephony_calls (already org-scoped via existing policies; ensure SELECT works)
-- (No-op if policies already permit org members.)
