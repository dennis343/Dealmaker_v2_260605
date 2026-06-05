INSERT INTO public.app_versions(version, released_at, summary)
VALUES ('0.398', now(), 'Marketing Analytics Stufe B (1/4): Executive Übersicht mit KPIs, Trend & Segmenten')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM public.app_versions v
CROSS JOIN (VALUES
  ('Executive-KPIs für Marketing',
   'Neue Übersicht /analytics/overview zeigt Leads, Qualifizierte, Termine, Gewonnene, Spend, CPL/CPQ/CPW und Conversion-Raten – inkl. Vergleich zur Vorperiode (7/30/90 Tage, 12 Monate).',
   0),
  ('Lead-Verlauf, Top-Kanäle & Schulden-Segmente',
   'Tagesgenauer Lead-Trend, Top-8-Kanäle nach utm_source und Verteilung der Leads über die Schulden-Segmente direkt im Übersichts-Dashboard.',
   1)
) AS t(title, description, pos)
WHERE v.version = '0.398';