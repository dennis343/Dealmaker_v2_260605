ALTER TABLE public.user_email_integrations
  ADD COLUMN IF NOT EXISTS access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS refresh_token_encrypted text;

REVOKE SELECT (access_token, refresh_token)
  ON public.user_email_integrations FROM authenticated, anon;
REVOKE UPDATE (access_token, refresh_token)
  ON public.user_email_integrations FROM authenticated, anon;
REVOKE INSERT (access_token, refresh_token)
  ON public.user_email_integrations FROM authenticated, anon;