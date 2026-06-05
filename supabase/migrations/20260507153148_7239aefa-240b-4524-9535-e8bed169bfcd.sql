
-- Fix 1: org-scope webhook policies
DROP POLICY IF EXISTS whe_manage ON public.webhook_endpoints;
DROP POLICY IF EXISTS whe_select ON public.webhook_endpoints;
DROP POLICY IF EXISTS whd_select ON public.webhook_deliveries;

CREATE POLICY whe_select ON public.webhook_endpoints
  FOR SELECT TO authenticated
  USING (is_org_member(organization_id) AND has_permission('manage_webhooks', organization_id));

CREATE POLICY whe_manage ON public.webhook_endpoints
  FOR ALL TO authenticated
  USING (is_org_member(organization_id) AND has_permission('manage_webhooks', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_webhooks', organization_id));

CREATE POLICY whd_select ON public.webhook_deliveries
  FOR SELECT TO authenticated
  USING (is_org_member(organization_id) AND has_permission('manage_webhooks', organization_id));

-- Fix 2: prevent any client (anon/authenticated) from reading sensitive secret columns on calendly_integrations
-- Server code uses the service role which bypasses these grants.
REVOKE SELECT (
  oauth_access_token,
  oauth_refresh_token,
  oauth_client_secret,
  personal_access_token,
  webhook_signing_key
) ON public.calendly_integrations FROM authenticated, anon;

-- Fix 3: device_pairing_tokens — explicitly deny client-side INSERT/UPDATE/DELETE.
-- Only service role (server functions) creates and redeems tokens; clients only read their own.
CREATE POLICY dpt_no_client_insert ON public.device_pairing_tokens
  FOR INSERT TO authenticated WITH CHECK (false);
CREATE POLICY dpt_no_client_update ON public.device_pairing_tokens
  FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY dpt_no_client_delete ON public.device_pairing_tokens
  FOR DELETE TO authenticated USING (false);
