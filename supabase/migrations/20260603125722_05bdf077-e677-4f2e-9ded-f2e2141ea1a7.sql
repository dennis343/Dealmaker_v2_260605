
-- Storage policies for `imports` bucket. Pfadkonvention: {organization_id}/{job_id}/source.{ext}
DO $$ BEGIN
  CREATE POLICY "imports bucket org admins read"
    ON storage.objects FOR SELECT TO authenticated
    USING (
      bucket_id = 'imports'
      AND public.is_org_member((storage.foldername(name))[1]::uuid)
      AND public.has_permission('manage_system_settings', (storage.foldername(name))[1]::uuid)
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "imports bucket org admins insert"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
      bucket_id = 'imports'
      AND public.is_org_member((storage.foldername(name))[1]::uuid)
      AND public.has_permission('manage_system_settings', (storage.foldername(name))[1]::uuid)
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "imports bucket org admins update"
    ON storage.objects FOR UPDATE TO authenticated
    USING (
      bucket_id = 'imports'
      AND public.is_org_member((storage.foldername(name))[1]::uuid)
      AND public.has_permission('manage_system_settings', (storage.foldername(name))[1]::uuid)
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "imports bucket org admins delete"
    ON storage.objects FOR DELETE TO authenticated
    USING (
      bucket_id = 'imports'
      AND public.is_org_member((storage.foldername(name))[1]::uuid)
      AND public.has_permission('manage_system_settings', (storage.foldername(name))[1]::uuid)
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
