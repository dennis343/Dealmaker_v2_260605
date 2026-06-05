-- 1a. module_status erweitern
ALTER TABLE public.module_status
  ADD COLUMN IF NOT EXISTS version      text        DEFAULT '1.0.0',
  ADD COLUMN IF NOT EXISTS channel      text        DEFAULT 'stable',
  ADD COLUMN IF NOT EXISTS locked       boolean     DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_reason  text,
  ADD COLUMN IF NOT EXISTS lock_until   timestamptz,
  ADD COLUMN IF NOT EXISTS installed_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS installed_by text        DEFAULT 'auto';

-- 1b. Versions-Historie (org-scoped, RLS)
CREATE TABLE IF NOT EXISTS public.module_version_history (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_key      text NOT NULL,
  from_version    text,
  to_version      text NOT NULL,
  direction       text NOT NULL CHECK (direction IN ('initial','upgrade','downgrade','sync')),
  applied_by      uuid REFERENCES auth.users(id),
  applied_at      timestamptz DEFAULT now(),
  notes           text
);
CREATE INDEX IF NOT EXISTS idx_mvh_org_module ON public.module_version_history(organization_id, module_key);
ALTER TABLE public.module_version_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mvh_select ON public.module_version_history;
CREATE POLICY mvh_select ON public.module_version_history
  FOR SELECT USING (public.is_org_member(organization_id));
DROP POLICY IF EXISTS mvh_manage ON public.module_version_history;
CREATE POLICY mvh_manage ON public.module_version_history
  FOR ALL USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id))
         WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));

-- 1c. instance_onboarding (org-scoped)
CREATE TABLE IF NOT EXISTS public.instance_onboarding (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  question_key    text NOT NULL,
  answer          jsonb,
  step            int  NOT NULL DEFAULT 1,
  answered_at     timestamptz DEFAULT now(),
  UNIQUE (organization_id, question_key)
);
ALTER TABLE public.instance_onboarding ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS io_select ON public.instance_onboarding;
CREATE POLICY io_select ON public.instance_onboarding
  FOR SELECT USING (public.is_org_member(organization_id));
DROP POLICY IF EXISTS io_manage ON public.instance_onboarding;
CREATE POLICY io_manage ON public.instance_onboarding
  FOR ALL USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id))
         WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));

-- 1d. settings: Defaults pro Org
INSERT INTO public.settings (organization_id, key, value)
SELECT o.id, k.key, k.value
FROM public.organizations o
CROSS JOIN (VALUES
  ('instance_name',        '"Dealmaker CRM"'::jsonb),
  ('instance_subtitle',    'null'::jsonb),
  ('instance_plan',        '"starter"'::jsonb),
  ('brand_logo_url',       'null'::jsonb),
  ('brand_color_primary',  '"#0B1525"'::jsonb),
  ('brand_color_accent',   '"#C9952A"'::jsonb),
  ('brand_app_title',      '"Dealmaker CRM"'::jsonb),
  ('onboarding_done',      'false'::jsonb),
  ('industry_config',      '{}'::jsonb)
) AS k(key, value)
ON CONFLICT (organization_id, key) DO NOTHING;

-- Master-Instanz: Wizard übersprungen
UPDATE public.settings SET value = 'true'::jsonb
WHERE key = 'onboarding_done';

-- 1e. module_status: 6 Module pro Org (mit module_name + Version)
INSERT INTO public.module_status (organization_id, module_key, module_name, version, installed_by, installed_at, enabled, status)
SELECT o.id, m.module_key, m.module_name, '1.0.0', 'initial', now(), true, 'unknown'::module_health
FROM public.organizations o
CROSS JOIN (VALUES
  ('core',              'Kern-CRM'),
  ('telephony',         'Telefonie'),
  ('call_intelligence', 'Live Coach'),
  ('analytics',         'Marketing Analytics'),
  ('outreach',          'Outreach'),
  ('whitelabel',        'Instanz-Setup')
) AS m(module_key, module_name)
ON CONFLICT (organization_id, module_key) DO UPDATE
  SET version      = COALESCE(public.module_status.version,      EXCLUDED.version),
      module_name  = COALESCE(public.module_status.module_name,  EXCLUDED.module_name),
      installed_at = COALESCE(public.module_status.installed_at, EXCLUDED.installed_at),
      installed_by = COALESCE(public.module_status.installed_by, EXCLUDED.installed_by);

-- Initial-Eintrag in der Versions-Historie
INSERT INTO public.module_version_history (organization_id, module_key, to_version, direction, notes)
SELECT ms.organization_id, ms.module_key, ms.version, 'initial', 'seeded by template setup'
FROM public.module_status ms
WHERE NOT EXISTS (
  SELECT 1 FROM public.module_version_history mvh
  WHERE mvh.organization_id = ms.organization_id
    AND mvh.module_key = ms.module_key
);

-- 1f. Permission "connect_personal_integrations"
UPDATE public.roles
   SET permissions = permissions || '["connect_personal_integrations"]'::jsonb
 WHERE name IN ('Super Admin','Admin')
   AND NOT (permissions ? 'connect_personal_integrations');

-- 1g. Storage-Bucket "branding"
INSERT INTO storage.buckets (id, name, public)
VALUES ('branding', 'branding', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "branding_public_read" ON storage.objects;
CREATE POLICY "branding_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'branding');

DROP POLICY IF EXISTS "branding_admin_write" ON storage.objects;
CREATE POLICY "branding_admin_write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'branding' AND public.has_permission('manage_system_settings'));

DROP POLICY IF EXISTS "branding_admin_update" ON storage.objects;
CREATE POLICY "branding_admin_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'branding' AND public.has_permission('manage_system_settings'));

DROP POLICY IF EXISTS "branding_admin_delete" ON storage.objects;
CREATE POLICY "branding_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'branding' AND public.has_permission('manage_system_settings'));