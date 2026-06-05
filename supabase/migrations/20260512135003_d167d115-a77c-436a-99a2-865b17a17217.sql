
-- 1) Helper: is_demo_user(uuid)
CREATE OR REPLACE FUNCTION public.is_demo_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = _user_id
      AND m.status = 'active'
      AND (r.name = 'Demo-User' OR (r.permissions ? 'demo_mode'))
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_demo_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_demo_user(uuid) TO authenticated;

-- 2) is_demo column on data tables
DO $$
DECLARE
  t text;
  data_tables text[] := ARRAY['deals','tasks','notes','contacts','call_sessions','telephony_calls','video_meetings'];
BEGIN
  FOREACH t IN ARRAY data_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=t) THEN
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false', t);
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(is_demo) WHERE is_demo = true', 'idx_'||t||'_is_demo', t);
    END IF;
  END LOOP;
END $$;

-- 3) Restrictive SELECT policies on data tables (demo users see only demo rows)
DO $$
DECLARE
  t text;
  data_tables text[] := ARRAY['deals','tasks','notes','contacts','call_sessions','telephony_calls','video_meetings'];
BEGIN
  FOREACH t IN ARRAY data_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=t) THEN
      EXECUTE format('DROP POLICY IF EXISTS demo_user_select_only_demo ON public.%I', t);
      EXECUTE format($f$
        CREATE POLICY demo_user_select_only_demo ON public.%I
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (NOT public.is_demo_user(auth.uid()) OR is_demo = true)
      $f$, t);
    END IF;
  END LOOP;
END $$;

-- 4) Restrictive write block (INSERT/UPDATE/DELETE) for demo users on data + config tables
DO $$
DECLARE
  t text;
  block_tables text[] := ARRAY[
    'deals','tasks','notes','contacts','call_sessions','telephony_calls','video_meetings',
    'call_recordings','call_transcripts','call_analyses','call_coaching','call_events','call_activities',
    'call_scripts','call_script_assignments','call_script_versions',
    'scoring_rules','scoring_profiles',
    'teams','team_members','roles','organization_members','organizations',
    'pipelines','pipeline_stages',
    'playbooks','playbook_entries',
    'webhook_endpoints','custom_field_definitions',
    'api_clients','calendly_integrations','user_video_integrations'
  ];
BEGIN
  FOREACH t IN ARRAY block_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=t) THEN
      EXECUTE format('DROP POLICY IF EXISTS demo_user_no_insert ON public.%I', t);
      EXECUTE format('DROP POLICY IF EXISTS demo_user_no_update ON public.%I', t);
      EXECUTE format('DROP POLICY IF EXISTS demo_user_no_delete ON public.%I', t);
      EXECUTE format($f$
        CREATE POLICY demo_user_no_insert ON public.%I
        AS RESTRICTIVE FOR INSERT TO authenticated
        WITH CHECK (NOT public.is_demo_user(auth.uid()))
      $f$, t);
      EXECUTE format($f$
        CREATE POLICY demo_user_no_update ON public.%I
        AS RESTRICTIVE FOR UPDATE TO authenticated
        USING (NOT public.is_demo_user(auth.uid()))
        WITH CHECK (NOT public.is_demo_user(auth.uid()))
      $f$, t);
      EXECUTE format($f$
        CREATE POLICY demo_user_no_delete ON public.%I
        AS RESTRICTIVE FOR DELETE TO authenticated
        USING (NOT public.is_demo_user(auth.uid()))
      $f$, t);
    END IF;
  END LOOP;
END $$;

-- 5) Demo sales inquiries table
CREATE TABLE IF NOT EXISTS public.demo_sales_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  user_id uuid,
  contact_name text NOT NULL,
  company text,
  email text NOT NULL,
  phone text,
  message text,
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.demo_sales_inquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dsi_insert_authenticated ON public.demo_sales_inquiries;
CREATE POLICY dsi_insert_authenticated ON public.demo_sales_inquiries
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());

DROP POLICY IF EXISTS dsi_select_admin ON public.demo_sales_inquiries;
CREATE POLICY dsi_select_admin ON public.demo_sales_inquiries
  FOR SELECT TO authenticated
  USING (
    organization_id IS NOT NULL
    AND public.is_org_member(organization_id)
    AND public.has_permission('manage_organization', organization_id)
  );

-- The restrictive demo block also applies via insert? No - we want demo users to be able to insert here.
-- Add explicit allowance: drop any restrictive policy for this table (none added above since not in list).
