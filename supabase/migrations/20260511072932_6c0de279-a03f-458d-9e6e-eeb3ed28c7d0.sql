DO $$ BEGIN
  CREATE TYPE public.addon_key AS ENUM ('marketing_analytics');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE public.addon_tier AS ENUM ('starter','pro','scale');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE public.addon_status AS ENUM ('pending','active','cancelled');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS public.organization_addons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  addon_key public.addon_key NOT NULL,
  tier public.addon_tier NOT NULL,
  status public.addon_status NOT NULL DEFAULT 'pending',
  monthly_surcharge_pct numeric NOT NULL DEFAULT 15,
  source_limit int NOT NULL,
  retention_days int NOT NULL,
  requested_by uuid,
  requested_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  cancelled_at timestamptz,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, addon_key)
);

CREATE INDEX IF NOT EXISTS idx_org_addons_org ON public.organization_addons(organization_id);
ALTER TABLE public.organization_addons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "members view org addons" ON public.organization_addons;
CREATE POLICY "members view org addons" ON public.organization_addons
  FOR SELECT USING (public.is_org_member(organization_id));
DROP POLICY IF EXISTS "members request addon" ON public.organization_addons;
CREATE POLICY "members request addon" ON public.organization_addons
  FOR INSERT WITH CHECK (public.is_org_member(organization_id) AND requested_by = auth.uid());
DROP POLICY IF EXISTS "members update org addon" ON public.organization_addons;
CREATE POLICY "members update org addon" ON public.organization_addons
  FOR UPDATE USING (public.is_org_member(organization_id))
  WITH CHECK (public.is_org_member(organization_id));

DROP TRIGGER IF EXISTS trg_org_addons_updated_at ON public.organization_addons;
CREATE TRIGGER trg_org_addons_updated_at
  BEFORE UPDATE ON public.organization_addons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.org_marketing_analytics_tier(_org_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT tier::text FROM public.organization_addons
  WHERE organization_id = _org_id AND addon_key = 'marketing_analytics' AND status = 'active'
  LIMIT 1;
$$;

WITH v AS (
  INSERT INTO public.app_versions (version, summary)
  VALUES ('0.417', 'Marketing Analytics als kostenpflichtiges Add-on mit Tarifabstufung')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, x.category::public.changelog_category, x.title, x.description, x.position FROM v, (VALUES
  ('feature','Marketing Analytics als Add-on buchbar','Ab sofort lässt sich Marketing Analytics als Upsell zu jedem Tarif hinzubuchen – 15 % der monatlichen Tarifgebühr extra.',1),
  ('feature','Drei Add-on-Stufen (Starter/Pro/Scale)','Starter: 1 angebundene Quelle, 30 Tage Datenhaltung, Übersicht & Kampagnen. Pro: 3 Quellen, 90 Tage, zusätzlich Funnel, Matrix & Kosten. Scale: alle Quellen, 365 Tage, voller Funktionsumfang inkl. Webhook-Log und Bulk-Import.',2),
  ('improvement','Upsell-Karten in der Tarifübersicht','Neuer Bereich „Add-ons" auf /pricing zeigt die drei Stufen mit konkretem Aufpreis basierend auf dem aktiven Tarif.',3)
) AS x(category, title, description, position);