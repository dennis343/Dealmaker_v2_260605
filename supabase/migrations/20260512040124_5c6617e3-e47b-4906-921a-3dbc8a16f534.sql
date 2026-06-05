DO $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.479', now(), 'Changelog zeigt Uhrzeit in MESZ')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;

  INSERT INTO public.changelog_entries (version_id, category, title, description)
  VALUES
    (v_id, 'improvement', 'Uhrzeit im Changelog',
     'Jeder Versions-Eintrag zeigt jetzt zusätzlich zur Datumsangabe die Uhrzeit der Veröffentlichung in MESZ (Europe/Berlin).');
END $$;
