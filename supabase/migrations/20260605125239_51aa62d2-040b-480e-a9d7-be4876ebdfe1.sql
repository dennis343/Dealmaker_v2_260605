
-- Conversion queues: re-scope policies to authenticated only
DROP POLICY IF EXISTS liconv_admin_all ON public.analytics_linkedin_conversion_queue;
DROP POLICY IF EXISTS liconv_select_admin ON public.analytics_linkedin_conversion_queue;
CREATE POLICY liconv_admin_all ON public.analytics_linkedin_conversion_queue
  FOR ALL TO authenticated
  USING (has_permission('manage_organization', organization_id))
  WITH CHECK (has_permission('manage_organization', organization_id));
CREATE POLICY liconv_select_admin ON public.analytics_linkedin_conversion_queue
  FOR SELECT TO authenticated
  USING (has_permission('manage_system_settings', organization_id));

DROP POLICY IF EXISTS meta_conv_admin_all ON public.analytics_meta_conversion_queue;
DROP POLICY IF EXISTS meta_conv_select_admin ON public.analytics_meta_conversion_queue;
CREATE POLICY meta_conv_admin_all ON public.analytics_meta_conversion_queue
  FOR ALL TO authenticated
  USING (has_permission('manage_organization', organization_id))
  WITH CHECK (has_permission('manage_organization', organization_id));
CREATE POLICY meta_conv_select_admin ON public.analytics_meta_conversion_queue
  FOR SELECT TO authenticated
  USING (has_permission('manage_system_settings', organization_id));

DROP POLICY IF EXISTS tt_conv_admin_all ON public.analytics_tiktok_conversion_queue;
DROP POLICY IF EXISTS tt_conv_select_admin ON public.analytics_tiktok_conversion_queue;
CREATE POLICY tt_conv_admin_all ON public.analytics_tiktok_conversion_queue
  FOR ALL TO authenticated
  USING (has_permission('manage_organization', organization_id))
  WITH CHECK (has_permission('manage_organization', organization_id));
CREATE POLICY tt_conv_select_admin ON public.analytics_tiktok_conversion_queue
  FOR SELECT TO authenticated
  USING (has_permission('manage_system_settings', organization_id));

DROP POLICY IF EXISTS gconv_admin_all ON public.analytics_google_conversion_queue;
DROP POLICY IF EXISTS gconv_select_org ON public.analytics_google_conversion_queue;
CREATE POLICY gconv_admin_all ON public.analytics_google_conversion_queue
  FOR ALL TO authenticated
  USING (has_permission('manage_organization', organization_id))
  WITH CHECK (has_permission('manage_organization', organization_id));
CREATE POLICY gconv_select_org ON public.analytics_google_conversion_queue
  FOR SELECT TO authenticated
  USING (is_org_member(organization_id));

-- Scheduled automation jobs
DROP POLICY IF EXISTS saj_select ON public.scheduled_automation_jobs;
CREATE POLICY saj_select ON public.scheduled_automation_jobs
  FOR SELECT TO authenticated
  USING (is_org_member(organization_id));

-- organization_members: re-scope to authenticated only (semantics preserved)
DROP POLICY IF EXISTS members_select ON public.organization_members;
CREATE POLICY members_select ON public.organization_members
  FOR SELECT TO authenticated
  USING ((user_id = auth.uid()) OR is_org_member(organization_id));

DROP POLICY IF EXISTS members_manage_others_select ON public.organization_members;
CREATE POLICY members_manage_others_select ON public.organization_members
  FOR SELECT TO authenticated
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id));

DROP POLICY IF EXISTS members_manage_others_insert ON public.organization_members;
CREATE POLICY members_manage_others_insert ON public.organization_members
  FOR INSERT TO authenticated
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_users', organization_id) AND ((user_id IS NULL) OR (user_id <> auth.uid())));

DROP POLICY IF EXISTS members_manage_others_update ON public.organization_members;
CREATE POLICY members_manage_others_update ON public.organization_members
  FOR UPDATE TO authenticated
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id) AND ((user_id IS NULL) OR (user_id <> auth.uid())))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_users', organization_id) AND ((user_id IS NULL) OR (user_id <> auth.uid())));

DROP POLICY IF EXISTS members_manage_others_delete ON public.organization_members;
CREATE POLICY members_manage_others_delete ON public.organization_members
  FOR DELETE TO authenticated
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id) AND ((user_id IS NULL) OR (user_id <> auth.uid())));
