CREATE TABLE IF NOT EXISTS public.client_error_rate_limits (
  fingerprint text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (fingerprint, window_start)
);
GRANT ALL ON public.client_error_rate_limits TO service_role;
ALTER TABLE public.client_error_rate_limits ENABLE ROW LEVEL SECURITY;
-- No policies: only service_role (bypasses RLS) writes/reads this table.

CREATE INDEX IF NOT EXISTS idx_cerl_window ON public.client_error_rate_limits (window_start);

-- Atomic increment + check helper. Returns the new count for the current minute window.
CREATE OR REPLACE FUNCTION public.bump_client_error_rate(_fp text, _limit integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _window timestamptz := date_trunc('minute', now());
  _count integer;
BEGIN
  INSERT INTO public.client_error_rate_limits (fingerprint, window_start, count)
  VALUES (_fp, _window, 1)
  ON CONFLICT (fingerprint, window_start)
  DO UPDATE SET count = public.client_error_rate_limits.count + 1
  RETURNING count INTO _count;

  -- Best-effort GC of buckets older than 1h.
  DELETE FROM public.client_error_rate_limits WHERE window_start < now() - interval '1 hour';

  RETURN _count;
END;
$$;
REVOKE ALL ON FUNCTION public.bump_client_error_rate(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_client_error_rate(text, integer) TO service_role;