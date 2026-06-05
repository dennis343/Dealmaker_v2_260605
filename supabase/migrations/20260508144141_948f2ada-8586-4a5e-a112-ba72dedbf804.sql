-- Telephony integrations: per-org provider config + API credentials
CREATE TABLE public.telephony_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'placetel', -- placetel | sipgate | twilio | generic
  display_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  -- API access (server-side only)
  api_base_url TEXT,
  api_token TEXT,
  api_username TEXT,
  api_password TEXT,
  default_caller_id TEXT,                 -- z. B. Nebenstelle / SIP-User
  default_from_number TEXT,
  -- Click-to-dial template (used for fallback when no native API call)
  clicktodial_url_template TEXT,
  -- Webhook (incoming events from provider)
  webhook_secret TEXT NOT NULL DEFAULT encode(gen_random_bytes(32), 'hex'),
  webhook_last_event_at TIMESTAMPTZ,
  webhook_last_error TEXT,
  -- bookkeeping
  last_test_at TIMESTAMPTZ,
  last_test_ok BOOLEAN,
  last_test_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID,
  updated_by UUID,
  UNIQUE(organization_id)
);

ALTER TABLE public.telephony_integrations ENABLE ROW LEVEL SECURITY;

CREATE POLICY ti_select ON public.telephony_integrations FOR SELECT
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));
CREATE POLICY ti_manage ON public.telephony_integrations FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings', organization_id));

-- Telephony calls: raw call records from provider API/webhooks
CREATE TABLE public.telephony_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_call_id TEXT,                   -- the carrier's call id
  direction TEXT NOT NULL DEFAULT 'outbound', -- outbound|inbound
  status TEXT NOT NULL DEFAULT 'initiated',  -- initiated|ringing|answered|ended|failed|canceled|no_answer
  from_number TEXT,
  to_number TEXT,
  to_number_normalized TEXT,
  caller_extension TEXT,
  initiated_at TIMESTAMPTZ DEFAULT now(),
  ringing_at TIMESTAMPTZ,
  answered_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER,
  ring_seconds INTEGER,
  hangup_cause TEXT,
  hangup_by TEXT,                          -- agent|customer|system
  recording_url TEXT,
  -- Linkage
  user_id UUID,                            -- agent who initiated/answered
  case_id UUID,
  contact_id UUID,
  call_activity_id UUID,
  -- Raw vendor payload for debugging
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id, provider, provider_call_id)
);

CREATE INDEX tc_org_user_idx ON public.telephony_calls(organization_id, user_id, initiated_at DESC);
CREATE INDEX tc_case_idx ON public.telephony_calls(case_id, initiated_at DESC);
CREATE INDEX tc_to_idx ON public.telephony_calls(organization_id, to_number_normalized);

ALTER TABLE public.telephony_calls ENABLE ROW LEVEL SECURITY;

CREATE POLICY tc_select ON public.telephony_calls FOR SELECT
  USING (is_org_member(organization_id) AND (
    user_id = auth.uid()
    OR has_permission('view_all_calls', organization_id)
    OR is_team_lead_for(user_id, organization_id)
  ));
-- Inserts/updates only via service role (webhook + server fn). No client write.

CREATE TRIGGER trg_ti_updated BEFORE UPDATE ON public.telephony_integrations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_tc_updated BEFORE UPDATE ON public.telephony_calls
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Realtime so power dialer can react live
ALTER PUBLICATION supabase_realtime ADD TABLE public.telephony_calls;
