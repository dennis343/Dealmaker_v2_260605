
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS is_internal_eskalator boolean NOT NULL DEFAULT false;

-- Function: ensure org has scale plan + active marketing_analytics scale addon
CREATE OR REPLACE FUNCTION public.grant_eskalator_full_access(_org_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.organizations
     SET is_internal_eskalator = true,
         current_plan = 'scale'::plan_tier,
         plan_started_at = COALESCE(plan_started_at, now())
   WHERE id = _org_id;

  INSERT INTO public.organization_addons (
    organization_id, addon_key, tier, status,
    monthly_surcharge_pct, source_limit, retention_days,
    activated_at, note
  ) VALUES (
    _org_id, 'marketing_analytics'::addon_key, 'scale'::addon_tier, 'active'::addon_status,
    0, 99, 365, now(), 'Eskalator-intern: kostenfrei freigeschaltet'
  )
  ON CONFLICT (organization_id, addon_key)
  DO UPDATE SET
    tier = 'scale'::addon_tier,
    status = 'active'::addon_status,
    monthly_surcharge_pct = 0,
    source_limit = 99,
    retention_days = 365,
    activated_at = COALESCE(public.organization_addons.activated_at, now()),
    cancelled_at = NULL,
    note = 'Eskalator-intern: kostenfrei freigeschaltet';
END;
$$;

-- Trigger function on organization_members
CREATE OR REPLACE FUNCTION public.trg_eskalator_member_grant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS NOT NULL AND lower(NEW.email) LIKE '%@eskalator.ag' THEN
    PERFORM public.grant_eskalator_full_access(NEW.organization_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_members_eskalator_grant ON public.organization_members;
CREATE TRIGGER organization_members_eskalator_grant
AFTER INSERT OR UPDATE OF email ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.trg_eskalator_member_grant();

-- Backfill existing eskalator orgs
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT DISTINCT organization_id
      FROM public.organization_members
     WHERE lower(email) LIKE '%@eskalator.ag'
  LOOP
    PERFORM public.grant_eskalator_full_access(r.organization_id);
  END LOOP;
END $$;

-- Changelog v0.443
INSERT INTO public.app_versions (version, summary, headline, intro)
VALUES (
  '0.443',
  'Eskalator-Mitarbeiter erhalten automatisch Scale + alle Add-ons. Tarife & Add-ons im Admin verwalten.',
  'Tarif-Verwaltung im Admin · Eskalator-Team voll freigeschaltet',
  'Du kannst ab sofort als Administrator Tarif und Add-ons jeder Organisation einsehen und ändern. Mitarbeiter mit @eskalator.ag-Adresse bekommen automatisch den Scale-Tarif inkl. aller Add-ons – kostenfrei.'
)
ON CONFLICT (version) DO UPDATE SET
  summary = EXCLUDED.summary,
  headline = EXCLUDED.headline,
  intro = EXCLUDED.intro;

INSERT INTO public.changelog_entries (version_id, category, title, benefit, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.benefit, c.description, c.position
FROM public.app_versions v
CROSS JOIN (VALUES
  ('feature', 'Tarife & Add-ons im Admin verwalten', 'Du siehst auf einen Blick, welcher Tarif und welche Add-ons aktiv sind – und kannst sie direkt anpassen.', 'Neuer Bereich „Tarif & Add-ons" unter Administration → Organisation. Tarif wechseln, Add-on-Stufe ändern, kostenfreie Freischaltung möglich.', 1),
  ('feature', 'Eskalator-Team kostenfrei voll freigeschaltet', 'Jede Adresse @eskalator.ag bekommt automatisch Scale inkl. Marketing-Analytics – ohne Aufpreis.', 'Beim Anlegen oder Bearbeiten eines Mitglieds prüft das System die E-Mail-Domain und aktiviert den höchsten Tarif sofort.', 2)
) AS c(category, title, benefit, description, position)
WHERE v.version = '0.443'
ON CONFLICT DO NOTHING;
