CREATE TABLE IF NOT EXISTS public.client_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  error_id TEXT NOT NULL UNIQUE,
  organization_id UUID NULL REFERENCES public.organizations(id) ON DELETE SET NULL,
  user_id UUID NULL,
  scope TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'error',
  message TEXT NOT NULL,
  stack TEXT NULL,
  url TEXT NULL,
  user_agent TEXT NULL,
  app_version TEXT NULL,
  context JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_errors_org_created
  ON public.client_errors (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_errors_user_created
  ON public.client_errors (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_errors_scope
  ON public.client_errors (scope);

ALTER TABLE public.client_errors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_errors_select_own" ON public.client_errors;
CREATE POLICY "client_errors_select_own"
ON public.client_errors
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "client_errors_select_org_admin" ON public.client_errors;
CREATE POLICY "client_errors_select_org_admin"
ON public.client_errors
FOR SELECT
TO authenticated
USING (
  organization_id IS NOT NULL
  AND public.has_permission('manage_users', organization_id)
);
