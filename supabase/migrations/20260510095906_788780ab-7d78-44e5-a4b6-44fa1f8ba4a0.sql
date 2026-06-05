DROP POLICY IF EXISTS dps_creator_insert ON public.device_pairing_sessions;
DROP POLICY IF EXISTS dps_creator_update ON public.device_pairing_sessions;
DROP POLICY IF EXISTS dps_admin_all ON public.device_pairing_sessions;
DROP POLICY IF EXISTS dps_admin_select ON public.device_pairing_sessions;
CREATE POLICY dps_admin_select ON public.device_pairing_sessions FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id));

DROP POLICY IF EXISTS pd_self_update ON public.paired_devices;
DROP POLICY IF EXISTS pd_admin_all ON public.paired_devices;
DROP POLICY IF EXISTS pd_admin_select ON public.paired_devices;
CREATE POLICY pd_admin_select ON public.paired_devices FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id));

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.paired_devices;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.device_pairing_sessions;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;