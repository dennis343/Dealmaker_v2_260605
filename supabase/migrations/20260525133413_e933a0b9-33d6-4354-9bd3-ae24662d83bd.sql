CREATE OR REPLACE FUNCTION public.seed_standard_roles(_org_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.roles(organization_id, name, description, permissions, is_system_role) VALUES
    (_org_id,'Super Admin','Voller Zugriff auf alle Funktionen','["all"]'::jsonb, true),
    (_org_id,'Admin','Administrative Aufgaben',
      '["view_dashboard","view_all_leads","create_leads","edit_leads","delete_leads","export_leads","view_sensitive_fields","view_ip_address","view_debt_amount","view_notes","create_notes","edit_notes","manage_pipeline","manage_scoring","manage_api","manage_webhooks","manage_users","view_audit_logs","manage_system_settings"]'::jsonb, true),
    (_org_id,'Sales Manager','Steuert Sales Team',
      '["view_dashboard","view_all_leads","create_leads","edit_leads","export_leads","view_sensitive_fields","view_debt_amount","view_notes","create_notes","edit_notes","manage_pipeline","manage_scoring","view_audit_logs"]'::jsonb, true),
    (_org_id,'Client Relations','Closer / Mandatsbetreuung',
      '["view_dashboard","view_all_leads","create_leads","edit_leads","view_sensitive_fields","view_debt_amount","view_notes","create_notes","edit_notes"]'::jsonb, true),
    (_org_id,'Setter','Setzt Termine',
      '["view_dashboard","view_own_leads","create_leads","edit_leads","view_notes","create_notes"]'::jsonb, true),
    (_org_id,'Closer','Schließt Mandate ab',
      '["view_dashboard","view_all_leads","edit_leads","view_sensitive_fields","view_debt_amount","view_notes","create_notes","edit_notes"]'::jsonb, true),
    (_org_id,'Backoffice','Verwaltung',
      '["view_dashboard","view_all_leads","edit_leads","view_notes","create_notes"]'::jsonb, true),
    (_org_id,'Viewer','Nur lesen',
      '["view_dashboard","view_all_leads","view_notes"]'::jsonb, true),
    (_org_id,'Compliance Viewer','Compliance / Datenschutz',
      '["view_dashboard","view_all_leads","view_sensitive_fields","view_ip_address","view_debt_amount","view_notes","view_audit_logs"]'::jsonb, true)
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.provision_new_instance(
  p_name text,
  p_slug text,
  p_admin_email text,
  p_primary_color text DEFAULT '#0F2A47',
  p_secondary_color text DEFAULT '#B91C1C'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _org_id uuid;
  _admin_role uuid;
BEGIN
  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN RAISE EXCEPTION 'name_required'; END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9][a-z0-9-]{1,50}$' THEN RAISE EXCEPTION 'invalid_slug'; END IF;
  IF p_admin_email IS NULL OR p_admin_email !~ '^[^@]+@[^@]+\.[^@]+$' THEN RAISE EXCEPTION 'invalid_email'; END IF;

  INSERT INTO public.organizations(id, name, slug, primary_color, secondary_color)
  VALUES (gen_random_uuid(), p_name, lower(p_slug), p_primary_color, p_secondary_color)
  RETURNING id INTO _org_id;

  PERFORM public.seed_standard_roles(_org_id);

  SELECT id INTO _admin_role FROM public.roles
    WHERE organization_id = _org_id AND name = 'Super Admin' LIMIT 1;

  INSERT INTO public.organization_members(organization_id, email, role_id, status)
  VALUES (_org_id, lower(trim(p_admin_email)), _admin_role, 'invited')
  ON CONFLICT DO NOTHING;

  RETURN _org_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _existing_member uuid;
  _org_id uuid;
BEGIN
  INSERT INTO public.profiles(id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO _existing_member FROM public.organization_members
    WHERE lower(email) = lower(NEW.email) AND user_id IS NULL LIMIT 1;

  IF _existing_member IS NOT NULL THEN
    UPDATE public.organization_members
      SET user_id = NEW.id, status='active', joined_at = now()
      WHERE id = _existing_member;
    RETURN NEW;
  END IF;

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
END;
$$;

REVOKE ALL ON FUNCTION public.provision_new_instance(text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.seed_standard_roles(uuid) FROM PUBLIC;

INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.649', now(), 'Multi-Tenant-Rollout: generischer handle_new_user, provision_new_instance RPC, seed_standard_roles')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, 'Multi-Tenant Provisioning RPC', 'provision_new_instance(...) legt Org, Standard-Rollen und Admin-Einladung in einem Aufruf an.', 1
FROM public.app_versions v WHERE v.version = '0.649'
UNION ALL
SELECT v.id, 'improvement'::changelog_category, 'handle_new_user generalisiert', 'Sonderfall für dennis@eskalator.ag entfernt — neue Instanzen funktionieren ohne Code-Anpassung.', 2
FROM public.app_versions v WHERE v.version = '0.649'
UNION ALL
SELECT v.id, 'improvement'::changelog_category, 'Wiederverwendbarer Rollen-Seeder', 'seed_standard_roles(org_id) extrahiert die Standardrollen für jede neue Org.', 3
FROM public.app_versions v WHERE v.version = '0.649'
ON CONFLICT DO NOTHING;