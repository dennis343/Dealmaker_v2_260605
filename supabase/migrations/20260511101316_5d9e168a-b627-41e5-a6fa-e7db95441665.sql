WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.441', now(), 'Leads-Liste sortieren & filtern')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, 'feature', 'Leads-Liste sortieren & filtern',
'Klicke in der Leads-Liste auf eine Spaltenüberschrift (Name, Phase, Score, Schulden, Land, Erstellt), um auf- oder absteigend zu sortieren. Neue Filter für Phase, Score-Label und Land oben über der Tabelle helfen dir, gezielt die richtigen Leads zu finden. Der CSV-Export berücksichtigt deine Filter automatisch.',
'Finde in Sekunden die Leads, die wirklich wichtig sind — ohne durch hunderte Zeilen zu scrollen.',
1 FROM v;