DO $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO app_versions(version, summary, released_at)
    VALUES ('0.488', 'Bugfix: Live-Skripte & Profil-Unterseiten wieder erreichbar', now())
    ON CONFLICT (version) DO UPDATE SET released_at = EXCLUDED.released_at
    RETURNING id INTO v_id;
  INSERT INTO changelog_entries(version_id, category, title, description)
  VALUES (v_id, 'fix',
    'Live-Skripte & Profil-Unterseiten wieder erreichbar',
    'Parent-Routen /profile und /profile/scripts hatten keinen Outlet, wodurch /profile/scripts, /profile/scripts/analytics und /profile/video-integrations leer blieben. Behoben.');
END $$;