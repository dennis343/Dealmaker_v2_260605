
-- 1) GA4 stage mapping: restrict write to admins
DROP POLICY IF EXISTS org_admin_write_ga4_mapping ON public.analytics_ga4_stage_mapping;
CREATE POLICY org_admin_write_ga4_mapping
  ON public.analytics_ga4_stage_mapping
  FOR ALL
  USING (
    public.is_org_member(organization_id)
    AND (
      public.has_permission('manage_system_settings', organization_id)
      OR public.has_permission('manage_organization', organization_id)
    )
  )
  WITH CHECK (
    public.is_org_member(organization_id)
    AND (
      public.has_permission('manage_system_settings', organization_id)
      OR public.has_permission('manage_organization', organization_id)
    )
  );

-- 2) Demo sales inquiries: allow owner to read their own submissions
DROP POLICY IF EXISTS dsi_select_own ON public.demo_sales_inquiries;
CREATE POLICY dsi_select_own
  ON public.demo_sales_inquiries
  FOR SELECT
  USING (auth.uid() IS NOT NULL AND user_id = auth.uid());

-- 3) client_error_rate_limits: default deny (service_role bypasses RLS)
DROP POLICY IF EXISTS cerl_no_public_access ON public.client_error_rate_limits;
CREATE POLICY cerl_no_public_access
  ON public.client_error_rate_limits
  FOR ALL
  TO authenticated, anon
  USING (false)
  WITH CHECK (false);
