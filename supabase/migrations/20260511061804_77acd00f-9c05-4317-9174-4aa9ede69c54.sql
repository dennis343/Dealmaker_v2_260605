INSERT INTO public.app_versions(version, released_at, summary)
VALUES ('0.399', now(), 'Marketing Analytics Stufe B (2/4): Funnel mit Drop-off und Quellen-Aufschlüsselung')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM public.app_versions v
CROSS JOIN (VALUES
  ('Funnel-Visualisierung Lead → Won',
   'Neue Seite /analytics/funnel zeigt die vier Stufen Leads, Qualifiziert, Termine, Gewonnen mit Drop-off, Conversion zur Vorstufe und Gesamtkonversion.',
   0),
  ('Funnel je utm_source',
   'Tabelle mit Lead-, Qualifiziert-, Termin- und Won-Zahlen pro Marketing-Quelle inklusive Lead→Won-Conversion-Rate.',
   1)
) AS t(title, description, pos)
WHERE v.version = '0.399';