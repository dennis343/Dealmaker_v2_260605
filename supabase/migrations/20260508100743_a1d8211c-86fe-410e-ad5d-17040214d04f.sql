WITH v AS (
  INSERT INTO public.app_versions (version, summary)
  VALUES ('0.325', 'Bug Reporter: Screenshot wieder funktionsfähig (oklch-Support).')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category,
  'Bug Reporter: Screenshot wieder funktionsfähig',
  'Die Screenshot-Funktion brach auf Seiten mit modernen CSS-Farben (oklch) ab und meldete „Screenshot fehlgeschlagen". Wir nutzen jetzt modern-screenshot, das diese Farbformate unterstützt; Fehler werden zudem detailliert angezeigt und protokolliert.',
  0
FROM v;