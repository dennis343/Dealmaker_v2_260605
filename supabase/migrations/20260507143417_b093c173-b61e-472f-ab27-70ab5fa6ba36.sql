
-- Saved Views (persönliche Filter)
CREATE TABLE public.saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  scope text NOT NULL,           -- 'leads' | 'appointments' | ...
  name text NOT NULL,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.saved_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY sv_select ON public.saved_views FOR SELECT
  USING (user_id = auth.uid() AND public.is_org_member(organization_id));
CREATE POLICY sv_manage ON public.saved_views FOR ALL
  USING (user_id = auth.uid() AND public.is_org_member(organization_id))
  WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));
CREATE INDEX idx_sv_user_scope ON public.saved_views(user_id, scope);
CREATE TRIGGER sv_set_updated BEFORE UPDATE ON public.saved_views
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- API Rate-Limits (Token Bucket fixed window)
CREATE TABLE public.api_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  api_client_id uuid NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (api_client_id, window_start)
);
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
CREATE POLICY arl_select ON public.api_rate_limits FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.api_clients c
    WHERE c.id = api_rate_limits.api_client_id
      AND public.is_org_member(c.organization_id)
      AND public.has_permission('manage_api')
  ));
CREATE INDEX idx_arl_client_window ON public.api_rate_limits(api_client_id, window_start DESC);

-- Add rate_limit_per_minute column to api_clients (default 120 req/min)
ALTER TABLE public.api_clients ADD COLUMN IF NOT EXISTS rate_limit_per_minute integer NOT NULL DEFAULT 120;

-- RPC: atomic increment + check, returns true if allowed
CREATE OR REPLACE FUNCTION public.api_rate_limit_check(_client_id uuid, _limit integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _win timestamptz := date_trunc('minute', now());
  _cnt integer;
BEGIN
  INSERT INTO public.api_rate_limits(api_client_id, window_start, request_count)
  VALUES (_client_id, _win, 1)
  ON CONFLICT (api_client_id, window_start)
  DO UPDATE SET request_count = api_rate_limits.request_count + 1
  RETURNING request_count INTO _cnt;
  -- Cleanup very old windows opportunistically (older than 1 hour)
  DELETE FROM public.api_rate_limits
   WHERE api_client_id = _client_id AND window_start < now() - interval '1 hour';
  RETURN _cnt <= _limit;
END $$;
REVOKE EXECUTE ON FUNCTION public.api_rate_limit_check(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_rate_limit_check(uuid, integer) TO service_role;
