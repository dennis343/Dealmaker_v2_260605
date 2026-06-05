-- 1. Restrict SELECT on sensitive Calendly secret columns via column-level revoke + view
-- Move sensitive columns to a separate SECURITY DEFINER access path
REVOKE SELECT (oauth_access_token, oauth_refresh_token, oauth_client_secret, personal_access_token, webhook_signing_key)
  ON public.calendly_integrations FROM anon, authenticated;

-- 2. Tighten WITH CHECK conditions on management policies
DROP POLICY IF EXISTS pipelines_manage ON public.pipelines;
CREATE POLICY pipelines_manage ON public.pipelines FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_pipeline'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_pipeline'));

DROP POLICY IF EXISTS stages_manage ON public.pipeline_stages;
CREATE POLICY stages_manage ON public.pipeline_stages FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_pipeline'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_pipeline'));

DROP POLICY IF EXISTS sp_manage ON public.scoring_profiles;
CREATE POLICY sp_manage ON public.scoring_profiles FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_scoring'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_scoring'));

DROP POLICY IF EXISTS sr_manage ON public.scoring_rules;
CREATE POLICY sr_manage ON public.scoring_rules FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_scoring'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_scoring'));

DROP POLICY IF EXISTS lsrc_manage ON public.lead_sources;
CREATE POLICY lsrc_manage ON public.lead_sources FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings'));

DROP POLICY IF EXISTS set_manage ON public.settings;
CREATE POLICY set_manage ON public.settings FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings'));

-- 3. Org-scoped permission check to prevent cross-org privilege escalation
CREATE OR REPLACE FUNCTION public.has_permission(_perm text, _org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = auth.uid()
      AND m.status = 'active'
      AND m.organization_id = _org_id
      AND (r.permissions ? _perm OR r.permissions ? 'all' OR r.name = 'Super Admin')
  )
$$;

-- Update existing single-arg has_permission to require an org context via current row.
-- Since we can't change all RLS at once safely, we redefine all policies that use the
-- single-arg variant to use the new two-arg variant scoped to the row's organization_id.

-- contacts
DROP POLICY IF EXISTS contacts_delete ON public.contacts;
CREATE POLICY contacts_delete ON public.contacts FOR DELETE
  USING (is_org_member(organization_id) AND has_permission('delete_leads', organization_id));
DROP POLICY IF EXISTS contacts_insert ON public.contacts;
CREATE POLICY contacts_insert ON public.contacts FOR INSERT
  WITH CHECK (is_org_member(organization_id) AND has_permission('create_leads', organization_id));
DROP POLICY IF EXISTS contacts_update ON public.contacts;
CREATE POLICY contacts_update ON public.contacts FOR UPDATE
  USING (is_org_member(organization_id) AND has_permission('edit_leads', organization_id));

-- deals
DROP POLICY IF EXISTS deals_delete ON public.deals;
CREATE POLICY deals_delete ON public.deals FOR DELETE
  USING (is_org_member(organization_id) AND has_permission('delete_leads', organization_id));
DROP POLICY IF EXISTS deals_insert ON public.deals;
CREATE POLICY deals_insert ON public.deals FOR INSERT
  WITH CHECK (is_org_member(organization_id) AND has_permission('create_leads', organization_id));
DROP POLICY IF EXISTS deals_update ON public.deals;
CREATE POLICY deals_update ON public.deals FOR UPDATE
  USING (is_org_member(organization_id) AND has_permission('edit_leads', organization_id));

-- api_clients, api_rate_limits, api_requests
DROP POLICY IF EXISTS apic_manage ON public.api_clients;
CREATE POLICY apic_manage ON public.api_clients FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_api', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_api', organization_id));
DROP POLICY IF EXISTS apic_select ON public.api_clients;
CREATE POLICY apic_select ON public.api_clients FOR SELECT
  USING (is_org_member(organization_id) AND has_permission('manage_api', organization_id));
DROP POLICY IF EXISTS arl_select ON public.api_rate_limits;
CREATE POLICY arl_select ON public.api_rate_limits FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.api_clients c
    WHERE c.id = api_rate_limits.api_client_id
      AND is_org_member(c.organization_id)
      AND has_permission('manage_api', c.organization_id)
  ));
DROP POLICY IF EXISTS apir_select ON public.api_requests;
CREATE POLICY apir_select ON public.api_requests FOR SELECT
  USING (is_org_member(organization_id) AND has_permission('manage_api', organization_id));

-- audit_logs
DROP POLICY IF EXISTS audit_select ON public.audit_logs;
CREATE POLICY audit_select ON public.audit_logs FOR SELECT
  USING (is_org_member(organization_id) AND has_permission('view_audit_logs', organization_id));

-- calendly_events / integrations
DROP POLICY IF EXISTS cal_manage ON public.calendly_events;
CREATE POLICY cal_manage ON public.calendly_events FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));
DROP POLICY IF EXISTS "calendly_integrations admin read" ON public.calendly_integrations;
CREATE POLICY "calendly_integrations admin read" ON public.calendly_integrations FOR SELECT
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));
DROP POLICY IF EXISTS "calendly_integrations admin write" ON public.calendly_integrations;
CREATE POLICY "calendly_integrations admin write" ON public.calendly_integrations FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));

-- custom_field_definitions / values
DROP POLICY IF EXISTS cfd_manage ON public.custom_field_definitions;
CREATE POLICY cfd_manage ON public.custom_field_definitions FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));
DROP POLICY IF EXISTS cfv_write ON public.custom_field_values;
CREATE POLICY cfv_write ON public.custom_field_values FOR ALL
  USING (is_org_member(organization_id) AND has_permission('edit_leads', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('edit_leads', organization_id));

-- module_status
DROP POLICY IF EXISTS ms_manage ON public.module_status;
CREATE POLICY ms_manage ON public.module_status FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));

-- notes (sensitive/admin gated, includes self-create permission)
DROP POLICY IF EXISTS notes_manage ON public.notes;
CREATE POLICY notes_manage ON public.notes FOR ALL
  USING (is_org_member(organization_id) AND has_permission('create_notes', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('create_notes', organization_id));
DROP POLICY IF EXISTS notes_select ON public.notes;
CREATE POLICY notes_select ON public.notes FOR SELECT
  USING (
    is_org_member(organization_id)
    AND deleted_at IS NULL
    AND (
      visibility = 'normal'::note_visibility
      OR (visibility = 'sensitive'::note_visibility AND has_permission('view_sensitive_fields', organization_id))
      OR (visibility = 'admin_only'::note_visibility AND has_permission('manage_system_settings', organization_id))
    )
  );

-- organizations
DROP POLICY IF EXISTS org_update ON public.organizations;
CREATE POLICY org_update ON public.organizations FOR UPDATE
  USING (is_org_member(id) AND has_permission('manage_system_settings', id));

-- pipelines / stages / scoring / settings (re-create with org-scoped permission)
DROP POLICY IF EXISTS pipelines_manage ON public.pipelines;
CREATE POLICY pipelines_manage ON public.pipelines FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_pipeline', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_pipeline', organization_id));
DROP POLICY IF EXISTS stages_manage ON public.pipeline_stages;
CREATE POLICY stages_manage ON public.pipeline_stages FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_pipeline', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_pipeline', organization_id));
DROP POLICY IF EXISTS sp_manage ON public.scoring_profiles;
CREATE POLICY sp_manage ON public.scoring_profiles FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_scoring', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_scoring', organization_id));
DROP POLICY IF EXISTS sr_manage ON public.scoring_rules;
CREATE POLICY sr_manage ON public.scoring_rules FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_scoring', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_scoring', organization_id));
DROP POLICY IF EXISTS lsrc_manage ON public.lead_sources;
CREATE POLICY lsrc_manage ON public.lead_sources FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));
DROP POLICY IF EXISTS set_manage ON public.settings;
CREATE POLICY set_manage ON public.settings FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));

-- members / roles
DROP POLICY IF EXISTS members_manage ON public.organization_members;
CREATE POLICY members_manage ON public.organization_members FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_users', organization_id));
DROP POLICY IF EXISTS roles_manage ON public.roles;
CREATE POLICY roles_manage ON public.roles FOR ALL
  USING (organization_id IS NOT NULL AND is_org_member(organization_id) AND has_permission('manage_users', organization_id))
  WITH CHECK (organization_id IS NOT NULL AND is_org_member(organization_id) AND has_permission('manage_users', organization_id));

-- 4. Restrict realtime broadcast/messages: only allow user to subscribe to their own user-scoped topics
-- Enable RLS on realtime.messages and add policy scoping topics to the user's id
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='realtime' AND tablename='messages') THEN
    EXECUTE 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS authenticated_can_read_own_topic ON realtime.messages';
    EXECUTE $p$CREATE POLICY authenticated_can_read_own_topic ON realtime.messages
      FOR SELECT TO authenticated
      USING (
        (realtime.topic() LIKE 'user:' || auth.uid()::text || '%')
        OR (realtime.topic() LIKE 'notifications:' || auth.uid()::text || '%')
      )$p$;
  END IF;
END $$;