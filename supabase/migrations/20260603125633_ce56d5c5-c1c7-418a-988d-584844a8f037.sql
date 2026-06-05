
-- Daten-Portal: Import/Export-Tabellen

-- Entity-Enum
DO $$ BEGIN
  CREATE TYPE public.import_entity AS ENUM ('leads','deals','activities','tasks','notes','companies','users');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.import_job_status AS ENUM ('draft','uploaded','mapped','validated','running','completed','failed','rolled_back');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- import_jobs
CREATE TABLE IF NOT EXISTS public.import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  entity public.import_entity NOT NULL,
  status public.import_job_status NOT NULL DEFAULT 'draft',
  source_filename text,
  source_storage_path text,
  total_rows integer NOT NULL DEFAULT 0,
  processed_rows integer NOT NULL DEFAULT 0,
  inserted_rows integer NOT NULL DEFAULT 0,
  updated_rows integer NOT NULL DEFAULT 0,
  skipped_rows integer NOT NULL DEFAULT 0,
  error_rows integer NOT NULL DEFAULT 0,
  headers jsonb NOT NULL DEFAULT '[]'::jsonb,
  preview jsonb NOT NULL DEFAULT '[]'::jsonb,
  mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_summary jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  rolled_back_at timestamptz
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_jobs TO authenticated;
GRANT ALL ON public.import_jobs TO service_role;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "import_jobs org admins read"
    ON public.import_jobs FOR SELECT TO authenticated
    USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "import_jobs org admins write"
    ON public.import_jobs FOR INSERT TO authenticated
    WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "import_jobs org admins update"
    ON public.import_jobs FOR UPDATE TO authenticated
    USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id))
    WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "import_jobs org admins delete"
    ON public.import_jobs FOR DELETE TO authenticated
    USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_import_jobs_org_created ON public.import_jobs(organization_id, created_at DESC);

-- import_job_rows
CREATE TABLE IF NOT EXISTS public.import_job_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.import_jobs(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL,
  row_index integer NOT NULL,
  source_row jsonb NOT NULL,
  resolved_row jsonb,
  target_id uuid,
  action text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_job_rows TO authenticated;
GRANT ALL ON public.import_job_rows TO service_role;
ALTER TABLE public.import_job_rows ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "import_job_rows org admins all"
    ON public.import_job_rows FOR ALL TO authenticated
    USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id))
    WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_import_job_rows_job ON public.import_job_rows(job_id, row_index);

-- import_templates
CREATE TABLE IF NOT EXISTS public.import_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  entity public.import_entity NOT NULL,
  name text NOT NULL,
  mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_templates TO authenticated;
GRANT ALL ON public.import_templates TO service_role;
ALTER TABLE public.import_templates ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "import_templates org admins all"
    ON public.import_templates FOR ALL TO authenticated
    USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id))
    WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- import_field_suggestions
CREATE TABLE IF NOT EXISTS public.import_field_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  entity public.import_entity NOT NULL,
  source_header text NOT NULL,
  suggested_key text,
  suggested_label text,
  sample_values jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'open',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.import_field_suggestions TO authenticated;
GRANT ALL ON public.import_field_suggestions TO service_role;
ALTER TABLE public.import_field_suggestions ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "import_field_suggestions org admins all"
    ON public.import_field_suggestions FOR ALL TO authenticated
    USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id))
    WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_field_suggestions_org_entity ON public.import_field_suggestions(organization_id, entity, status);

-- Trigger updated_at
DROP TRIGGER IF EXISTS trg_import_jobs_updated ON public.import_jobs;
CREATE TRIGGER trg_import_jobs_updated BEFORE UPDATE ON public.import_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_import_templates_updated ON public.import_templates;
CREATE TRIGGER trg_import_templates_updated BEFORE UPDATE ON public.import_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
