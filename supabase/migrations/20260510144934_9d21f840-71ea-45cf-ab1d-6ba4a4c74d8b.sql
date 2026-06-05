
CREATE TABLE IF NOT EXISTS public.fonio_agent_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT false,
  agent_id text,
  agent_name text,
  phone_number text,
  language text NOT NULL DEFAULT 'de-DE',
  voice text,
  use_outbound boolean NOT NULL DEFAULT true,
  use_inbound boolean NOT NULL DEFAULT true,
  use_voicemail boolean NOT NULL DEFAULT true,
  auto_trigger_on_new_lead boolean NOT NULL DEFAULT false,
  greeting_script text,
  qualification_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  webhook_url text,
  api_version text NOT NULL DEFAULT '3.1',
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_by uuid,
  UNIQUE (organization_id)
);

ALTER TABLE public.fonio_agent_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "fonio_cfg_select_members" ON public.fonio_agent_configs
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

CREATE POLICY "fonio_cfg_insert_admin" ON public.fonio_agent_configs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_org_member(organization_id) AND (public.has_permission('manage_telephony', organization_id) OR public.has_permission('all', organization_id)));

CREATE POLICY "fonio_cfg_update_admin" ON public.fonio_agent_configs
  FOR UPDATE TO authenticated
  USING (public.is_org_member(organization_id) AND (public.has_permission('manage_telephony', organization_id) OR public.has_permission('all', organization_id)));

CREATE POLICY "fonio_cfg_delete_admin" ON public.fonio_agent_configs
  FOR DELETE TO authenticated
  USING (public.is_org_member(organization_id) AND (public.has_permission('manage_telephony', organization_id) OR public.has_permission('all', organization_id)));

CREATE TRIGGER fonio_cfg_updated_at BEFORE UPDATE ON public.fonio_agent_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.fonio_call_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  external_call_id text,
  agent_id text,
  direction text NOT NULL DEFAULT 'outbound',
  status text NOT NULL DEFAULT 'initiated',
  from_number text,
  to_number text,
  duration_seconds integer,
  is_voicemail boolean NOT NULL DEFAULT false,
  transcript text,
  summary text,
  audio_url text,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  raw_payload jsonb,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS fonio_call_logs_org_created_idx ON public.fonio_call_logs (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS fonio_call_logs_external_idx ON public.fonio_call_logs (external_call_id);
CREATE INDEX IF NOT EXISTS fonio_call_logs_deal_idx ON public.fonio_call_logs (deal_id);

ALTER TABLE public.fonio_call_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "fonio_logs_select_members" ON public.fonio_call_logs
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

CREATE TRIGGER fonio_logs_updated_at BEFORE UPDATE ON public.fonio_call_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
