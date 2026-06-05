
CREATE TABLE IF NOT EXISTS public.analytics_ga4_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text,
  enabled boolean NOT NULL DEFAULT true,
  max_attempts integer NOT NULL DEFAULT 5,
  retry_backoff_seconds integer[] NOT NULL DEFAULT ARRAY[60, 300, 900, 3600, 14400],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_ga4_settings TO authenticated;
GRANT ALL ON public.analytics_ga4_settings TO service_role;

ALTER TABLE public.analytics_ga4_settings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "ga4_settings_select_members" ON public.analytics_ga4_settings
    FOR SELECT TO authenticated
    USING (public.is_org_member(organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "ga4_settings_write_admins" ON public.analytics_ga4_settings
    FOR ALL TO authenticated
    USING (public.has_permission('manage_system_settings', organization_id))
    WITH CHECK (public.has_permission('manage_system_settings', organization_id));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.analytics_ga4_event_queue
  ADD COLUMN IF NOT EXISTS next_retry_at timestamptz,
  ADD COLUMN IF NOT EXISTS test_mode boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_ga4_queue_pending_due
  ON public.analytics_ga4_event_queue (organization_id, next_retry_at)
  WHERE status = 'pending';

ALTER TABLE public.analytics_ga4_stage_mapping
  ADD COLUMN IF NOT EXISTS custom_event_name text;
