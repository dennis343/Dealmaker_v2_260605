
DROP POLICY IF EXISTS "calendly_integrations admin read" ON public.calendly_integrations;
DROP POLICY IF EXISTS "calendly_integrations admin write" ON public.calendly_integrations;

CREATE POLICY "calendly_integrations admin read"
  ON public.calendly_integrations FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings'));

CREATE POLICY "calendly_integrations admin write"
  ON public.calendly_integrations FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings'));
