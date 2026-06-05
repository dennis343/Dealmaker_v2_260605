-- Phase 9: encrypt all remaining plaintext token/secret columns
-- 1) user_calendar_integrations
ALTER TABLE public.user_calendar_integrations
  DROP COLUMN IF EXISTS access_token,
  DROP COLUMN IF EXISTS refresh_token,
  ADD COLUMN IF NOT EXISTS access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS refresh_token_encrypted text;
REVOKE SELECT (access_token_encrypted, refresh_token_encrypted)
  ON public.user_calendar_integrations FROM authenticated, anon;

-- 2) user_email_integrations: drop unused legacy plaintext SMTP password
ALTER TABLE public.user_email_integrations
  DROP COLUMN IF EXISTS smtp_password;

-- 3) user_connections
ALTER TABLE public.user_connections
  DROP COLUMN IF EXISTS google_oauth_access_token,
  DROP COLUMN IF EXISTS google_oauth_refresh_token,
  ADD COLUMN IF NOT EXISTS google_oauth_access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS google_oauth_refresh_token_encrypted text;
REVOKE SELECT (google_oauth_access_token_encrypted, google_oauth_refresh_token_encrypted)
  ON public.user_connections FROM authenticated, anon;

-- 4a) user_calendly_integrations
ALTER TABLE public.user_calendly_integrations
  DROP COLUMN IF EXISTS personal_access_token,
  DROP COLUMN IF EXISTS oauth_access_token,
  DROP COLUMN IF EXISTS oauth_refresh_token,
  DROP COLUMN IF EXISTS oauth_client_secret,
  DROP COLUMN IF EXISTS webhook_signing_key,
  ADD COLUMN IF NOT EXISTS personal_access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS oauth_access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS oauth_refresh_token_encrypted text,
  ADD COLUMN IF NOT EXISTS oauth_client_secret_encrypted text,
  ADD COLUMN IF NOT EXISTS webhook_signing_key_encrypted text;
REVOKE SELECT (
  personal_access_token_encrypted, oauth_access_token_encrypted,
  oauth_refresh_token_encrypted, oauth_client_secret_encrypted, webhook_signing_key_encrypted
) ON public.user_calendly_integrations FROM authenticated, anon;

-- 4b) calendly_integrations (org-level)
ALTER TABLE public.calendly_integrations
  DROP COLUMN IF EXISTS personal_access_token,
  DROP COLUMN IF EXISTS oauth_access_token,
  DROP COLUMN IF EXISTS oauth_refresh_token,
  DROP COLUMN IF EXISTS oauth_client_secret,
  DROP COLUMN IF EXISTS webhook_signing_key,
  ADD COLUMN IF NOT EXISTS personal_access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS oauth_access_token_encrypted text,
  ADD COLUMN IF NOT EXISTS oauth_refresh_token_encrypted text,
  ADD COLUMN IF NOT EXISTS oauth_client_secret_encrypted text,
  ADD COLUMN IF NOT EXISTS webhook_signing_key_encrypted text;
REVOKE SELECT (
  personal_access_token_encrypted, oauth_access_token_encrypted,
  oauth_refresh_token_encrypted, oauth_client_secret_encrypted, webhook_signing_key_encrypted
) ON public.calendly_integrations FROM authenticated, anon;

-- 5) analytics_api_keys
ALTER TABLE public.analytics_api_keys
  DROP COLUMN IF EXISTS key_value,
  ADD COLUMN IF NOT EXISTS key_value_encrypted text;
REVOKE SELECT (key_value_encrypted)
  ON public.analytics_api_keys FROM authenticated, anon;

-- Changelog
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.606', now(), 'Phase 9: Verschlüsselung aller Klartext-Tokens.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.pos FROM v, (VALUES
  ('security', 'Google-Kalender-Tokens verschlüsselt', 'Access- und Refresh-Tokens in user_calendar_integrations werden serverseitig verschlüsselt; Klartext-Spalten entfernt.', 0),
  ('security', 'Google-OAuth-Tokens (E-Mail) verschlüsselt', 'Klartext-Tokens in user_connections entfernt; nur verschlüsselte Speicherung. Bestehende Verbindungen müssen neu autorisiert werden.', 1),
  ('security', 'Calendly-Tokens verschlüsselt', 'PAT, OAuth-Tokens, Client-Secret und Webhook-Signing-Key in calendly_integrations und user_calendly_integrations werden verschlüsselt gespeichert.', 2),
  ('security', 'Marketing-API-Keys verschlüsselt', 'Facebook/Google-Ads/LinkedIn/TikTok/Webhook-Tokens in analytics_api_keys werden verschlüsselt gespeichert; Klartext nicht mehr abrufbar.', 3),
  ('security', 'Legacy SMTP-Spalte entfernt', 'Ungenutzte Klartext-Spalte user_email_integrations.smtp_password gelöscht.', 4)
) AS c(category, title, description, pos);