
-- Erweiterungen auf deals
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS debt_range text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS person_type text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS lead_type text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS source_page text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS source_domain text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS newsletter boolean NOT NULL DEFAULT false;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS urgent boolean NOT NULL DEFAULT false;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS qualified boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_deals_debt_range ON public.deals(debt_range);
CREATE INDEX IF NOT EXISTS idx_deals_person_type ON public.deals(person_type);
CREATE INDEX IF NOT EXISTS idx_deals_lead_type ON public.deals(lead_type);

-- ─── analytics_lead_touchpoints ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_lead_touchpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id uuid REFERENCES public.deals(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  utm_id text,
  utm_source_platform text,
  utm_creative_format text,
  utm_marketing_tactic text,
  gclid text,
  gbraid text,
  wbraid text,
  fbclid text,
  msclkid text,
  ttclid text,
  li_fat_id text,
  ga_client_id text,
  fbp text,
  fbc text,
  landing_page text,
  referrer text,
  device_type text,
  funnel_stage text NOT NULL DEFAULT 'lead',
  stage_updated_at timestamptz,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_touchpoints_org ON public.analytics_lead_touchpoints(organization_id);
CREATE INDEX IF NOT EXISTS idx_touchpoints_deal ON public.analytics_lead_touchpoints(deal_id);
CREATE INDEX IF NOT EXISTS idx_touchpoints_source ON public.analytics_lead_touchpoints(utm_source);
CREATE INDEX IF NOT EXISTS idx_touchpoints_campaign ON public.analytics_lead_touchpoints(utm_campaign);
CREATE INDEX IF NOT EXISTS idx_touchpoints_stage ON public.analytics_lead_touchpoints(funnel_stage);
CREATE INDEX IF NOT EXISTS idx_touchpoints_date ON public.analytics_lead_touchpoints(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_touchpoints_creative ON public.analytics_lead_touchpoints(utm_creative_format);
CREATE INDEX IF NOT EXISTS idx_touchpoints_tactic ON public.analytics_lead_touchpoints(utm_marketing_tactic);
CREATE INDEX IF NOT EXISTS idx_touchpoints_device ON public.analytics_lead_touchpoints(device_type);

ALTER TABLE public.analytics_lead_touchpoints ENABLE ROW LEVEL SECURITY;
CREATE POLICY "touchpoints_select_org" ON public.analytics_lead_touchpoints
  FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "touchpoints_modify_admin" ON public.analytics_lead_touchpoints
  FOR ALL USING (public.has_permission('manage_organization', organization_id))
  WITH CHECK (public.has_permission('manage_organization', organization_id));

-- ─── analytics_api_keys ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  platform text NOT NULL,
  key_name text NOT NULL,
  key_value text,
  active boolean NOT NULL DEFAULT true,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id, platform, key_name)
);
CREATE INDEX IF NOT EXISTS idx_api_keys_org ON public.analytics_api_keys(organization_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_lookup ON public.analytics_api_keys(platform, key_name) WHERE active;

ALTER TABLE public.analytics_api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "api_keys_admin_all" ON public.analytics_api_keys
  FOR ALL USING (public.has_permission('manage_organization', organization_id))
  WITH CHECK (public.has_permission('manage_organization', organization_id));

CREATE TRIGGER trg_api_keys_updated_at BEFORE UPDATE ON public.analytics_api_keys
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── analytics_google_conversion_queue ──────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_google_conversion_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  gclid text,
  gbraid text,
  wbraid text,
  conversion_name text NOT NULL DEFAULT 'Lead',
  conversion_time timestamptz NOT NULL DEFAULT now(),
  conversion_value numeric(10,2),
  status text NOT NULL DEFAULT 'pending',
  uploaded_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_gconv_status ON public.analytics_google_conversion_queue(status);
CREATE INDEX IF NOT EXISTS idx_gconv_org ON public.analytics_google_conversion_queue(organization_id);

ALTER TABLE public.analytics_google_conversion_queue ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gconv_select_org" ON public.analytics_google_conversion_queue
  FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "gconv_admin_all" ON public.analytics_google_conversion_queue
  FOR ALL USING (public.has_permission('manage_organization', organization_id))
  WITH CHECK (public.has_permission('manage_organization', organization_id));

-- ─── analytics_webhook_log ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_webhook_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  payload_type text,
  deal_id uuid,
  raw_payload jsonb,
  status text,
  error_msg text,
  ip_address inet,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_webhook_log_org ON public.analytics_webhook_log(organization_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_log_status ON public.analytics_webhook_log(status);

ALTER TABLE public.analytics_webhook_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "webhook_log_select_org" ON public.analytics_webhook_log
  FOR SELECT USING (organization_id IS NOT NULL AND public.is_org_member(organization_id));

-- ─── analytics_manual_spend ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_manual_spend (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  period text NOT NULL,
  utm_source text NOT NULL,
  utm_campaign text,
  spend_eur numeric(12,2) NOT NULL,
  notes text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_manual_spend_org ON public.analytics_manual_spend(organization_id, period);

ALTER TABLE public.analytics_manual_spend ENABLE ROW LEVEL SECURITY;
CREATE POLICY "spend_select_org" ON public.analytics_manual_spend
  FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "spend_admin_all" ON public.analytics_manual_spend
  FOR ALL USING (public.has_permission('manage_organization', organization_id))
  WITH CHECK (public.has_permission('manage_organization', organization_id));

CREATE TRIGGER trg_manual_spend_updated_at BEFORE UPDATE ON public.analytics_manual_spend
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
