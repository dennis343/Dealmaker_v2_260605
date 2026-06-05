
INSERT INTO public.module_status (organization_id, module_key, module_name, status, enabled)
SELECT o.id, m.key, m.name, m.status::module_health, true
FROM public.organizations o
CROSS JOIN (VALUES
  ('power_dialer', 'Power Dialer', 'healthy'),
  ('notifications', 'Benachrichtigungen', 'healthy'),
  ('devices', 'Geräte-Management', 'healthy'),
  ('email_queue', 'E-Mail-Versand', 'healthy'),
  ('email_auth', 'Auth-E-Mails', 'unknown'),
  ('email_transactional', 'App-E-Mails', 'healthy'),
  ('admin_users', 'Benutzerverwaltung', 'healthy'),
  ('teams', 'Teams', 'healthy')
) AS m(key, name, status)
ON CONFLICT (organization_id, module_key) DO UPDATE
  SET module_name = EXCLUDED.module_name;

CREATE OR REPLACE FUNCTION public.refresh_module_status(_org_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _email_dlq int;
  _email_failed int;
  _webhook_pending int;
  _calls_failed int;
BEGIN
  IF NOT public.is_org_member(_org_id) THEN
    RAISE EXCEPTION 'not a member of organization';
  END IF;

  SELECT count(*) INTO _email_dlq
    FROM public.email_send_log
    WHERE status = 'dlq' AND created_at > now() - interval '1 hour';
  SELECT count(*) INTO _email_failed
    FROM public.email_send_log
    WHERE status = 'failed' AND created_at > now() - interval '1 hour';

  UPDATE public.module_status
     SET status = (CASE WHEN _email_dlq > 0 THEN 'critical'
                        WHEN _email_failed > 5 THEN 'warning'
                        ELSE 'healthy' END)::module_health,
         last_event_at = now()
   WHERE organization_id = _org_id AND module_key = 'email_queue';

  SELECT count(*) INTO _webhook_pending
    FROM public.webhook_deliveries
    WHERE organization_id = _org_id
      AND status IN ('pending','retrying')
      AND created_at < now() - interval '15 minutes';
  UPDATE public.module_status
     SET status = (CASE WHEN _webhook_pending > 10 THEN 'warning' ELSE 'healthy' END)::module_health
   WHERE organization_id = _org_id AND module_key = 'outbound_webhooks';

  SELECT count(*) INTO _calls_failed
    FROM public.call_recordings
    WHERE organization_id = _org_id
      AND status = 'failed' AND created_at > now() - interval '1 day';
  UPDATE public.module_status
     SET status = (CASE WHEN _calls_failed > 0 THEN 'warning' ELSE 'healthy' END)::module_health
   WHERE organization_id = _org_id AND module_key = 'calls';
END $$;

GRANT EXECUTE ON FUNCTION public.refresh_module_status(uuid) TO authenticated;
