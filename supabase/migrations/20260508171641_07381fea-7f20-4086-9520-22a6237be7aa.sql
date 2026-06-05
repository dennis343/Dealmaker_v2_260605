WITH v AS (
  INSERT INTO public.app_versions(version, released_at, summary)
  VALUES ('0.359', now(), 'Aufnahme-Regeln werden persistiert und das Formular zeigt den aktuellen Wert.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT v.id, 'fix'::changelog_category,
       'Call Intelligence: Aufnahme-Regel speichert wirklich',
       'Die Standard-Aufnahme-Regel wird jetzt als echtes Upsert (auf Org-Default-Scope) gespeichert. Das Formular hydratisiert sich beim Laden aus der bestehenden Regel, sodass nach Rückkehr auf die Seite der zuletzt gespeicherte Wert sichtbar ist.'
FROM v;