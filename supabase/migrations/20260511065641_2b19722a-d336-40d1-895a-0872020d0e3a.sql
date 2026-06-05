CREATE UNIQUE INDEX IF NOT EXISTS uq_manual_spend_period_src_camp
  ON public.analytics_manual_spend (organization_id, period, utm_source, COALESCE(utm_campaign, ''));