ALTER TABLE public.call_sessions
  ADD COLUMN IF NOT EXISTS stream_nonce text,
  ADD COLUMN IF NOT EXISTS stream_nonce_used_at timestamptz;

CREATE INDEX IF NOT EXISTS call_sessions_stream_nonce_idx
  ON public.call_sessions (stream_nonce)
  WHERE stream_nonce IS NOT NULL;