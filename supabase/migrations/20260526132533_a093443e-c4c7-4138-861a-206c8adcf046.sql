
CREATE TABLE public.company_context_crawl_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid,
  requested_url text NOT NULL,
  final_url text,
  ok boolean NOT NULL DEFAULT false,
  status_code integer,
  error text,
  context_chars integer,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_cccl_org_time ON public.company_context_crawl_logs(organization_id, created_at DESC);
CREATE INDEX idx_cccl_user_time ON public.company_context_crawl_logs(user_id, created_at DESC);

GRANT SELECT ON public.company_context_crawl_logs TO authenticated;
GRANT ALL ON public.company_context_crawl_logs TO service_role;

ALTER TABLE public.company_context_crawl_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cccl_select_admin"
ON public.company_context_crawl_logs
FOR SELECT
TO authenticated
USING (
  public.is_org_member(organization_id)
  AND public.has_permission('manage_system_settings', organization_id)
);
