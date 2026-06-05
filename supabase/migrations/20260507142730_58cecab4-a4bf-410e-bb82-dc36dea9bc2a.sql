
CREATE TABLE IF NOT EXISTS public.calendly_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  auth_method text NOT NULL DEFAULT 'pat' CHECK (auth_method IN ('pat','oauth')),
  -- PAT
  personal_access_token text,
  -- OAuth
  oauth_client_id text,
  oauth_client_secret text,
  oauth_access_token text,
  oauth_refresh_token text,
  oauth_token_expires_at timestamptz,
  -- Account info (resolved from /users/me)
  calendly_user_uri text,
  calendly_organization_uri text,
  calendly_user_email text,
  calendly_scheduling_url text,
  -- Webhook
  webhook_subscription_uri text,
  webhook_signing_key text,
  webhook_scope text DEFAULT 'organization' CHECK (webhook_scope IN ('user','organization')),
  webhook_events jsonb DEFAULT '["invitee.created","invitee.canceled"]'::jsonb,
  -- Status
  is_connected boolean NOT NULL DEFAULT false,
  last_connected_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid
);

ALTER TABLE public.calendly_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "calendly_integrations admin read"
  ON public.calendly_integrations FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_integrations'));

CREATE POLICY "calendly_integrations admin write"
  ON public.calendly_integrations FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_integrations'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_integrations'));

CREATE TRIGGER trg_calendly_integrations_updated
  BEFORE UPDATE ON public.calendly_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
