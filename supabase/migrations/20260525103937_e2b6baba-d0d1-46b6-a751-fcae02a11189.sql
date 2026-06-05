ALTER TABLE public.sparring_sessions
  ADD COLUMN IF NOT EXISTS company_context_url text,
  ADD COLUMN IF NOT EXISTS company_context text,
  ADD COLUMN IF NOT EXISTS company_context_fetched_at timestamptz;