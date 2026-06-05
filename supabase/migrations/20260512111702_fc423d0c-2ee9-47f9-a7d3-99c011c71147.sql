ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS industry text,
  ADD COLUMN IF NOT EXISTS main_topic text,
  ADD COLUMN IF NOT EXISTS products jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS target_audience text,
  ADD COLUMN IF NOT EXISTS tone_profile jsonb NOT NULL DEFAULT jsonb_build_object(
    'tone', '',
    'do', '[]'::jsonb,
    'dont', '[]'::jsonb,
    'examples', ''
  ),
  ADD COLUMN IF NOT EXISTS sender_email text,
  ADD COLUMN IF NOT EXISTS domain text,
  ADD COLUMN IF NOT EXISTS ai_feature_flags jsonb NOT NULL DEFAULT jsonb_build_object(
    'smart_paste', true,
    'script_suggestor', true,
    'coaching', true,
    'call_notes', true
  ),
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

-- Super-Admin-only Update-Policy für das Org-Profil
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='organizations'
      AND policyname='Super Admins can update their organization profile'
  ) THEN
    EXECUTE $p$
      CREATE POLICY "Super Admins can update their organization profile"
      ON public.organizations
      FOR UPDATE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.organization_members om
          JOIN public.roles r ON r.id = om.role_id
          WHERE om.organization_id = organizations.id
            AND om.user_id = auth.uid()
            AND r.name = 'Super Admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1
          FROM public.organization_members om
          JOIN public.roles r ON r.id = om.role_id
          WHERE om.organization_id = organizations.id
            AND om.user_id = auth.uid()
            AND r.name = 'Super Admin'
        )
      );
    $p$;
  END IF;
END $$;