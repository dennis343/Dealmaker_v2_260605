
ALTER TABLE public.telephony_integrations
  ADD COLUMN IF NOT EXISTS api_token_encrypted text,
  ADD COLUMN IF NOT EXISTS api_username_encrypted text,
  ADD COLUMN IF NOT EXISTS api_password_encrypted text;

REVOKE SELECT (api_token, api_username, api_password)
  ON public.telephony_integrations FROM authenticated, anon;
REVOKE UPDATE (api_token, api_username, api_password)
  ON public.telephony_integrations FROM authenticated, anon;
REVOKE INSERT (api_token, api_username, api_password)
  ON public.telephony_integrations FROM authenticated, anon;
