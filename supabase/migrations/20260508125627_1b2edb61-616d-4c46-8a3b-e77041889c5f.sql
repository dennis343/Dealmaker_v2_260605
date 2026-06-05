
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _org_id uuid;
  _admin_role uuid;
  _existing_member uuid;
BEGIN
  INSERT INTO public.profiles(id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;

  IF lower(NEW.email) = 'dennis@eskalator.ag' THEN
    SELECT id INTO _org_id FROM public.organizations WHERE slug='verbracken' LIMIT 1;
    SELECT id INTO _admin_role FROM public.roles WHERE organization_id=_org_id AND name='Super Admin' LIMIT 1;
    INSERT INTO public.organization_members(organization_id, user_id, email, role_id, status, joined_at)
    VALUES (_org_id, NEW.id, NEW.email, _admin_role, 'active', now())
    ON CONFLICT (organization_id, email) DO UPDATE
      SET user_id = NEW.id, status='active', joined_at = now(), role_id = _admin_role;
    RETURN NEW;
  END IF;

  SELECT id INTO _existing_member FROM public.organization_members
    WHERE lower(email) = lower(NEW.email) AND user_id IS NULL LIMIT 1;
  IF _existing_member IS NOT NULL THEN
    UPDATE public.organization_members
      SET user_id = NEW.id, status='active', joined_at = now()
      WHERE id = _existing_member;
    RETURN NEW;
  END IF;

  -- No invite found -> add as pending waitlist member to default org
  SELECT id INTO _org_id FROM public.organizations
    ORDER BY created_at ASC LIMIT 1;
  IF _org_id IS NOT NULL THEN
    INSERT INTO public.organization_members(organization_id, user_id, email, status, role_id)
    VALUES (_org_id, NEW.id, NEW.email, 'pending', NULL)
    ON CONFLICT (organization_id, email) DO UPDATE
      SET user_id = NEW.id;
  END IF;
  UPDATE public.profiles SET is_active = false WHERE id = NEW.id;
  RETURN NEW;
END $function$;

-- Backfill missing pending row for existing Google signup
INSERT INTO public.organization_members(organization_id, user_id, email, status, role_id)
SELECT '473e7d70-4234-4cce-a658-2bc0bc7e3628'::uuid, p.id, p.email, 'pending', NULL
FROM public.profiles p
WHERE p.email = 'mafajom@gmail.com'
  AND NOT EXISTS (
    SELECT 1 FROM public.organization_members m WHERE m.user_id = p.id OR lower(m.email) = lower(p.email)
  );

INSERT INTO public.app_versions(version, summary)
VALUES ('0.333', 'Waitlist-Benutzer werden zuverlässig in der Nutzerverwaltung angezeigt + Statusübersicht');

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'improvement', 'Wartelisten-Nutzer in Admin sichtbar', 'Neuregistrierungen über Google-OAuth werden automatisch als ausstehende Mitglieder in der Nutzerverwaltung angezeigt.', 1
FROM public.app_versions WHERE version='0.333';

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'feature', 'Statusübersicht Nutzerverwaltung', 'Header zeigt jetzt Gesamtanzahl, aktive, eingeladene und wartelistige Nutzer; ausstehende Anträge sind hervorgehoben.', 2
FROM public.app_versions WHERE version='0.333';
