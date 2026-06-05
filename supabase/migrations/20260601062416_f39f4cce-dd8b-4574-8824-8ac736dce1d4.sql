
-- GA4 Lead-Event Mapping & Queue
CREATE TABLE IF NOT EXISTS public.analytics_ga4_stage_mapping (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  pipeline_id      uuid REFERENCES public.pipelines(id) ON DELETE CASCADE,
  stage_id         uuid NOT NULL REFERENCES public.pipeline_stages(id) ON DELETE CASCADE,
  ga4_event_name   text NOT NULL CHECK (ga4_event_name IN (
    'generate_lead','qualify_lead','disqualify_lead',
    'working_lead','close_convert_lead','close_unconvert_lead'
  )),
  value_field      text,
  currency         text DEFAULT 'EUR',
  send_to_ga4      boolean NOT NULL DEFAULT true,
  send_to_gads     boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, stage_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_ga4_stage_mapping TO authenticated;
GRANT ALL ON public.analytics_ga4_stage_mapping TO service_role;

ALTER TABLE public.analytics_ga4_stage_mapping ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_member_select_ga4_mapping" ON public.analytics_ga4_stage_mapping
  FOR SELECT TO authenticated
  USING (organization_id IN (SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()));

CREATE POLICY "org_admin_write_ga4_mapping" ON public.analytics_ga4_stage_mapping
  FOR ALL TO authenticated
  USING (organization_id IN (SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()))
  WITH CHECK (organization_id IN (SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()));

CREATE INDEX IF NOT EXISTS idx_ga4_mapping_org_stage ON public.analytics_ga4_stage_mapping(organization_id, stage_id);

-- Event Queue
CREATE TABLE IF NOT EXISTS public.analytics_ga4_event_queue (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id          uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  ga4_event_name   text NOT NULL,
  client_id        text,
  gclid            text,
  event_value      numeric(14,2),
  currency         text DEFAULT 'EUR',
  event_params     jsonb NOT NULL DEFAULT '{}'::jsonb,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','skipped')),
  attempts         int NOT NULL DEFAULT 0,
  last_attempt_at  timestamptz,
  error_message    text,
  created_at       timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_ga4_event_queue TO authenticated;
GRANT ALL ON public.analytics_ga4_event_queue TO service_role;

ALTER TABLE public.analytics_ga4_event_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_member_select_ga4_queue" ON public.analytics_ga4_event_queue
  FOR SELECT TO authenticated
  USING (organization_id IN (SELECT organization_id FROM public.organization_members WHERE user_id = auth.uid()));

CREATE INDEX IF NOT EXISTS idx_ga4_queue_status ON public.analytics_ga4_event_queue(status, created_at);
CREATE INDEX IF NOT EXISTS idx_ga4_queue_org ON public.analytics_ga4_event_queue(organization_id, created_at DESC);

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.touch_ga4_mapping_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS trg_ga4_mapping_updated_at ON public.analytics_ga4_stage_mapping;
CREATE TRIGGER trg_ga4_mapping_updated_at
  BEFORE UPDATE ON public.analytics_ga4_stage_mapping
  FOR EACH ROW EXECUTE FUNCTION public.touch_ga4_mapping_updated_at();
