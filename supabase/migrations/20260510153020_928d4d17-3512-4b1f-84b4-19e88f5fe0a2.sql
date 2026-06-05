
CREATE TABLE public.user_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email_provider text CHECK (email_provider IN ('microsoft365','google','imap','other')),
  email_address text,
  email_display_name text,
  email_imap_host text,
  email_imap_port int,
  email_smtp_host text,
  email_smtp_port int,
  email_status text NOT NULL DEFAULT 'not_configured',
  email_last_error text,
  telephony_extension text,
  telephony_caller_id text,
  telephony_status text NOT NULL DEFAULT 'not_configured',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, organization_id)
);

ALTER TABLE public.user_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users read own connections"
  ON public.user_connections FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "users insert own connections"
  ON public.user_connections FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));

CREATE POLICY "users update own connections"
  ON public.user_connections FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "users delete own connections"
  ON public.user_connections FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "org admins read connections in org"
  ON public.user_connections FOR SELECT TO authenticated
  USING (public.has_permission('manage_users', organization_id));

CREATE TRIGGER trg_user_connections_updated
  BEFORE UPDATE ON public.user_connections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
