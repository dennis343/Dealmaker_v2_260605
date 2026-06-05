-- 1) Replace broad public-list SELECT policy with one that allows ONLY authenticated
--    org members to list/search inside their own org folder. Direct public-URL
--    fetches still work because public buckets bypass RLS for /object/public/.
DROP POLICY IF EXISTS branding_public_read ON storage.objects;
CREATE POLICY branding_member_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'branding'
    AND public.is_org_member(((storage.foldername(name))[1])::uuid)
  );

-- 2) Tighten write policies: derive org_id from the first path segment and
--    require manage_system_settings ON THAT org (not "any" org).
DROP POLICY IF EXISTS branding_admin_write   ON storage.objects;
DROP POLICY IF EXISTS branding_admin_update  ON storage.objects;
DROP POLICY IF EXISTS branding_admin_delete  ON storage.objects;

CREATE POLICY branding_admin_write ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'branding'
    AND public.has_permission('manage_system_settings', ((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY branding_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'branding'
    AND public.has_permission('manage_system_settings', ((storage.foldername(name))[1])::uuid)
  )
  WITH CHECK (
    bucket_id = 'branding'
    AND public.has_permission('manage_system_settings', ((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY branding_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'branding'
    AND public.has_permission('manage_system_settings', ((storage.foldername(name))[1])::uuid)
  );