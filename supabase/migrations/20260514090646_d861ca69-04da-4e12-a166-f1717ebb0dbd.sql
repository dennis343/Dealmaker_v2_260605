
-- 1) Per-user Calendly integration
CREATE TABLE IF NOT EXISTS public.user_calendly_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  auth_method text NOT NULL DEFAULT 'pat' CHECK (auth_method IN ('pat','oauth')),
  personal_access_token text,
  oauth_client_id text,
  oauth_client_secret text,
  oauth_access_token text,
  oauth_refresh_token text,
  oauth_token_expires_at timestamptz,
  calendly_user_uri text,
  calendly_organization_uri text,
  calendly_user_email text,
  calendly_scheduling_url text,
  webhook_subscription_uri text UNIQUE,
  webhook_signing_key text,
  webhook_scope text DEFAULT 'user' CHECK (webhook_scope IN ('user','organization')),
  webhook_events jsonb DEFAULT '["invitee.created","invitee.canceled"]'::jsonb,
  is_connected boolean NOT NULL DEFAULT false,
  last_connected_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_calendly_org ON public.user_calendly_integrations(organization_id);
CREATE INDEX IF NOT EXISTS idx_user_calendly_webhook ON public.user_calendly_integrations(webhook_subscription_uri);

ALTER TABLE public.user_calendly_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "uci own read" ON public.user_calendly_integrations
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "uci own write" ON public.user_calendly_integrations
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "uci admin read" ON public.user_calendly_integrations
  FOR SELECT USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));

CREATE TRIGGER uci_set_updated_at BEFORE UPDATE ON public.user_calendly_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2) Mark org-level integration explicitly as fallback
ALTER TABLE public.calendly_integrations
  ADD COLUMN IF NOT EXISTS is_org_fallback boolean NOT NULL DEFAULT true;

-- 3) Per-user calendar integration (Google / Microsoft) — schema only, flows wired later
CREATE TABLE IF NOT EXISTS public.user_calendar_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google','microsoft')),
  access_token text,
  refresh_token text,
  token_expires_at timestamptz,
  account_email text,
  calendar_id text,
  sync_enabled boolean NOT NULL DEFAULT true,
  last_sync_at timestamptz,
  is_connected boolean NOT NULL DEFAULT false,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);
ALTER TABLE public.user_calendar_integrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "uca own all" ON public.user_calendar_integrations
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER uca_set_updated_at BEFORE UPDATE ON public.user_calendar_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4) Per-user outbound email integration
CREATE TABLE IF NOT EXISTS public.user_email_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google','microsoft','smtp')),
  from_address text,
  display_name text,
  access_token text,
  refresh_token text,
  token_expires_at timestamptz,
  smtp_host text,
  smtp_port int,
  smtp_username text,
  smtp_password text,
  smtp_secure boolean DEFAULT true,
  is_connected boolean NOT NULL DEFAULT false,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);
ALTER TABLE public.user_email_integrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "uei own all" ON public.user_email_integrations
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER uei_set_updated_at BEFORE UPDATE ON public.user_email_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5) Track which user owns an incoming Calendly event (NULL = org fallback)
ALTER TABLE public.calendly_events
  ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS calendly_owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
