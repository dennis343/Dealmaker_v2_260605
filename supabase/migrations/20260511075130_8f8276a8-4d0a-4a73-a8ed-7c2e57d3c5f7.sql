
WITH v AS (
  INSERT INTO public.app_versions(version, released_at, summary) VALUES ('0.420', now(), 'Performance-Hardening für große Datenmengen')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement','Datenbank-Indizes für Skalierung','Über 40 zusätzliche Indizes auf Fremdschlüssel und Hot-Paths halten Listen, Pipeline und Analytics auch bei zehntausenden Einträgen schnell.',1),
  ('improvement','Smart-Caching im Frontend','React-Query nutzt jetzt 30s staleTime und 5min gcTime, ohne Refetch beim Fenster-Fokus. Seitenwechsel sind sofort.',2),
  ('improvement','Pipeline-Limit & Composite-Indexes','Pipeline-Board lädt Top 500 nach Score, neue Composite-Indexes beschleunigen Filter und Sortierung.',3)
) c(category,title,description,position);
