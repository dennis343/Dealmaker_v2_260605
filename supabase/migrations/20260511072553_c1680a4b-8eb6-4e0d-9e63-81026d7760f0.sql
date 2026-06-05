WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.416','Modul-Erklärungen & Hilfe-Update', now())
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Nutzenbasierte Erklärungen & Hilfe',
'Neuer ausklappbarer Erklärblock oben in Marketing Analytics und im Admin-Bereich „Telefonie & Calls" (zeigt Zweck, Vorteile und Voraussetzungen). Hilfeseite erweitert um Marketing Analytics, gebündelte Telefonie-Verwaltung und Abschnitt „Was ist neu?".', 1 FROM v;