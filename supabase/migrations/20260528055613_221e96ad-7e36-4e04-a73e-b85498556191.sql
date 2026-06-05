
CREATE TABLE IF NOT EXISTS public.dsgvo_requests (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id UUID NOT NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('export','deletion')),
  subject_type TEXT NOT NULL CHECK (subject_type IN ('lead','contact','user')),
  subject_id UUID,
  subject_email TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','completed','rejected')),
  requested_by UUID,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  completed_by UUID,
  notes TEXT,
  export_payload JSONB,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dsgvo_requests_org ON public.dsgvo_requests(organization_id, status, requested_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dsgvo_requests TO authenticated;
GRANT ALL ON public.dsgvo_requests TO service_role;
ALTER TABLE public.dsgvo_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dsgvo_requests admin read" ON public.dsgvo_requests;
CREATE POLICY "dsgvo_requests admin read" ON public.dsgvo_requests
  FOR SELECT TO authenticated
  USING (public.has_permission('manage_system_settings', organization_id));
DROP POLICY IF EXISTS "dsgvo_requests admin write" ON public.dsgvo_requests;
CREATE POLICY "dsgvo_requests admin write" ON public.dsgvo_requests
  FOR ALL TO authenticated
  USING (public.has_permission('manage_system_settings', organization_id))
  WITH CHECK (public.has_permission('manage_system_settings', organization_id));

CREATE TABLE IF NOT EXISTS public.dsgvo_consent_log (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id UUID NOT NULL,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('lead','contact','user')),
  subject_id UUID,
  subject_email TEXT,
  consent_type TEXT NOT NULL CHECK (consent_type IN ('marketing','recording','tracking','dpa','other')),
  granted BOOLEAN NOT NULL,
  source TEXT,
  evidence JSONB,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dsgvo_consent_org ON public.dsgvo_consent_log(organization_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_dsgvo_consent_subject ON public.dsgvo_consent_log(organization_id, subject_type, subject_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dsgvo_consent_log TO authenticated;
GRANT ALL ON public.dsgvo_consent_log TO service_role;
ALTER TABLE public.dsgvo_consent_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dsgvo_consent admin read" ON public.dsgvo_consent_log;
CREATE POLICY "dsgvo_consent admin read" ON public.dsgvo_consent_log
  FOR SELECT TO authenticated
  USING (public.has_permission('manage_system_settings', organization_id));
DROP POLICY IF EXISTS "dsgvo_consent admin write" ON public.dsgvo_consent_log;
CREATE POLICY "dsgvo_consent admin write" ON public.dsgvo_consent_log
  FOR ALL TO authenticated
  USING (public.has_permission('manage_system_settings', organization_id))
  WITH CHECK (public.has_permission('manage_system_settings', organization_id));

CREATE TABLE IF NOT EXISTS public.dsgvo_retention_policies (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id UUID NOT NULL,
  entity TEXT NOT NULL CHECK (entity IN ('leads','calls','messages','tasks','audit_logs','call_recordings','transcripts')),
  retention_days INTEGER NOT NULL CHECK (retention_days >= 0 AND retention_days <= 36500),
  auto_delete BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, entity)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dsgvo_retention_policies TO authenticated;
GRANT ALL ON public.dsgvo_retention_policies TO service_role;
ALTER TABLE public.dsgvo_retention_policies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dsgvo_retention admin read" ON public.dsgvo_retention_policies;
CREATE POLICY "dsgvo_retention admin read" ON public.dsgvo_retention_policies
  FOR SELECT TO authenticated
  USING (public.has_permission('manage_system_settings', organization_id));
DROP POLICY IF EXISTS "dsgvo_retention admin write" ON public.dsgvo_retention_policies;
CREATE POLICY "dsgvo_retention admin write" ON public.dsgvo_retention_policies
  FOR ALL TO authenticated
  USING (public.has_permission('manage_system_settings', organization_id))
  WITH CHECK (public.has_permission('manage_system_settings', organization_id));

DROP TRIGGER IF EXISTS trg_dsgvo_requests_updated_at ON public.dsgvo_requests;
CREATE TRIGGER trg_dsgvo_requests_updated_at
  BEFORE UPDATE ON public.dsgvo_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_dsgvo_retention_updated_at ON public.dsgvo_retention_policies;
CREATE TRIGGER trg_dsgvo_retention_updated_at
  BEFORE UPDATE ON public.dsgvo_retention_policies
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
