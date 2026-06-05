WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.353', now(), 'Call Intelligence Audit-Seite + Audio-Format-Fix für Live-Gesprächsradar')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature'::text, 'Call Intelligence Audit-Seite', 'Neue Admin-Seite listet vergangene Live-Gesprächsradar-Sitzungen mit KPI-Zusammenfassung pro Gespräch.', 1),
  ('fix'::text, 'Audio-Format-Fix Live-Gesprächsradar', 'Edge Function akzeptiert nun das tatsächliche Audio-Format (webm/opus) und meldet keine falsche mp3-Codierung mehr an Gemini.', 2)
) AS c(category, title, description, position);