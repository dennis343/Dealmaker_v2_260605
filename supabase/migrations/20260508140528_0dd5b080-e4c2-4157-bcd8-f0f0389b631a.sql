WITH v AS (
  INSERT INTO public.app_versions (version, summary)
  VALUES ('0.341', 'Telefonie: Placetel als Click-to-Call-Provider auswählbar')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category,
       'Placetel als Telefonie-Provider',
       'In der Admin-Telefonie kann jetzt „Placetel (Desktop / CTI)" gewählt werden. Standardmäßig wird das callto:-Protokoll an die installierte Placetel-Desktop-App übergeben; optional kann die Placetel Click-Dial-API als URL-Template hinterlegt werden.',
       0
FROM v;
