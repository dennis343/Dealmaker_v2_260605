-- 1) organizations: hide trial card metadata from regular members
REVOKE SELECT (trial_card_last4, trial_card_brand, trial_card_holder, trial_card_exp)
  ON public.organizations FROM authenticated, anon;

-- Helper for the billing UI to fetch card metadata when allowed.
CREATE OR REPLACE FUNCTION public.get_org_trial_card(_org_id uuid)
RETURNS TABLE (
  trial_card_last4 text,
  trial_card_brand text,
  trial_card_holder text,
  trial_card_exp text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT o.trial_card_last4, o.trial_card_brand, o.trial_card_holder, o.trial_card_exp
  FROM public.organizations o
  WHERE o.id = _org_id
    AND public.is_org_member(_org_id)
    AND public.has_permission('manage_system_settings', _org_id);
$$;
REVOKE EXECUTE ON FUNCTION public.get_org_trial_card(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_org_trial_card(uuid) TO authenticated;

-- 2) user_connections: drop org-admin read of credential columns
DROP POLICY IF EXISTS "org admins read connections in org" ON public.user_connections;

-- 3) Marketing conversion queues with hashed PII: restrict SELECT to admins
DROP POLICY IF EXISTS meta_conv_select_org ON public.analytics_meta_conversion_queue;
CREATE POLICY meta_conv_select_admin ON public.analytics_meta_conversion_queue
  FOR SELECT
  USING (public.has_permission('manage_system_settings', organization_id));

DROP POLICY IF EXISTS liconv_select_org ON public.analytics_linkedin_conversion_queue;
CREATE POLICY liconv_select_admin ON public.analytics_linkedin_conversion_queue
  FOR SELECT
  USING (public.has_permission('manage_system_settings', organization_id));

DROP POLICY IF EXISTS tt_conv_select_org ON public.analytics_tiktok_conversion_queue;
CREATE POLICY tt_conv_select_admin ON public.analytics_tiktok_conversion_queue
  FOR SELECT
  USING (public.has_permission('manage_system_settings', organization_id));

-- 4) call_consents: restrict SELECT to record owner or recording/audit admins
DROP POLICY IF EXISTS cc_select ON public.call_consents;
CREATE POLICY cc_select ON public.call_consents
  FOR SELECT
  USING (
    is_org_member(organization_id) AND (
      granted_by_user_id = auth.uid()
      OR has_permission('manage_recording_policies', organization_id)
      OR has_permission('view_all_calls', organization_id)
    )
  );

-- 5) Changelog entry for v0.563
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.563', now(), 'Sicherheits-Härtung: Karten-, Credential- und PII-Daten')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Strengere Sichtbarkeit für sensible Daten',
       'Trial-Kreditkartendaten in der Organisation sind jetzt nur noch für Admins mit manage_system_settings sichtbar; Outreach-Cron-Endpunkte verlangen einen serverseitigen CRON_SECRET (kein öffentlicher Anon-Key mehr); OAuth-Tokens und SMTP-Passwörter in user_connections lesen ausschließlich die Eigentümer:innen; gehashte E-Mail/Phone in den Marketing-Conversion-Queues und Anruf-Consent-Datensätze sind nur für berechtigte Admins lesbar.',
       1
FROM v;