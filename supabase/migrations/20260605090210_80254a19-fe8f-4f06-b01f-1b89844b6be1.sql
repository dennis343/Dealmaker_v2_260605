-- M-9: Replace admin SELECT on base table with a secret-free view.

DROP POLICY IF EXISTS "uci admin read" ON public.user_calendly_integrations;

CREATE OR REPLACE VIEW public.user_calendly_integrations_admin_overview
WITH (security_invoker = true) AS
SELECT
  id,
  user_id,
  organization_id,
  auth_method,
  oauth_client_id,
  oauth_token_expires_at,
  calendly_user_uri,
  calendly_organization_uri,
  calendly_user_email,
  calendly_scheduling_url,
  webhook_subscription_uri,
  webhook_scope,
  webhook_events,
  is_connected,
  last_connected_at,
  last_error,
  created_at,
  updated_at,
  (personal_access_token_encrypted IS NOT NULL) AS has_personal_access_token,
  (oauth_access_token_encrypted IS NOT NULL)    AS has_oauth_access_token,
  (oauth_refresh_token_encrypted IS NOT NULL)   AS has_oauth_refresh_token,
  (oauth_client_secret_encrypted IS NOT NULL)   AS has_oauth_client_secret,
  (webhook_signing_key_encrypted IS NOT NULL)   AS has_webhook_signing_key
FROM public.user_calendly_integrations;

-- The view is security_invoker, so RLS on the base table is enforced.
-- Add a dedicated admin-read policy on the base table that only allows the
-- non-secret column access path via the view's invoker context. Simplest:
-- grant SELECT on the view + add a base-table policy that allows admins to
-- read but only when invoked through this view's column list.
-- Postgres can't gate per-column easily; instead we add an admin policy that
-- allows SELECT on the base table to admins, then REVOKE the encrypted
-- columns at the column level.

CREATE POLICY "uci admin read meta"
ON public.user_calendly_integrations
FOR SELECT
TO authenticated
USING (
  is_org_member(organization_id)
  AND has_permission('manage_system_settings'::text, organization_id)
);

-- Column-level: forbid admins from SELECTing encrypted columns. Owners
-- still see them via "uci own read" because column privileges combine with
-- table privileges and `authenticated` keeps SELECT on the non-secret
-- columns only.
REVOKE SELECT (
  personal_access_token_encrypted,
  oauth_access_token_encrypted,
  oauth_refresh_token_encrypted,
  oauth_client_secret_encrypted,
  webhook_signing_key_encrypted
) ON public.user_calendly_integrations FROM authenticated;

-- service_role retains full access (bypasses RLS + has table grants).
GRANT SELECT ON public.user_calendly_integrations_admin_overview TO authenticated;
GRANT ALL ON public.user_calendly_integrations_admin_overview TO service_role;