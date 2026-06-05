
ALTER TABLE public.telephony_calls
  ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'initiated',
  ADD COLUMN IF NOT EXISTS state_reason text,
  ADD COLUMN IF NOT EXISTS sip_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS outbound_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS connected_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_event_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_telephony_calls_state
  ON public.telephony_calls (organization_id, state, initiated_at DESC);

CREATE TABLE IF NOT EXISTS public.telephony_call_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  telephony_call_id uuid REFERENCES public.telephony_calls(id) ON DELETE CASCADE,
  provider_call_id text,
  provider text,
  event_type text NOT NULL,
  state text,
  state_reason text,
  direction text,
  endpoint text,
  status_code integer,
  message text,
  raw_payload jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tce_call_time
  ON public.telephony_call_events (telephony_call_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_tce_provider_call_id
  ON public.telephony_call_events (organization_id, provider_call_id);
CREATE INDEX IF NOT EXISTS idx_tce_org_time
  ON public.telephony_call_events (organization_id, occurred_at DESC);

ALTER TABLE public.telephony_call_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tce_select ON public.telephony_call_events;
CREATE POLICY tce_select ON public.telephony_call_events
  FOR SELECT
  USING (
    public.is_org_member(organization_id)
    AND public.has_permission('manage_system_settings', organization_id)
  );
