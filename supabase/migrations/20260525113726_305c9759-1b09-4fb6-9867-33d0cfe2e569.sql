
INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.647', now(), 'E2E-Smoketest neuer Module + Layout-Fix Drill-Analytics')
ON CONFLICT (version) DO NOTHING;

WITH v AS (SELECT id FROM public.app_versions WHERE version='0.647')
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, x.cat::changelog_category, x.title, x.description, x.pos FROM v,
(VALUES
  ('fix','Drill-Analytics: KPI-Karten passen jetzt in den Viewport','Die drei KPI-Karten (Versuche, Ø Score, Trend) brechen lange Labels nun korrekt um und schneiden den rechten Rand nicht mehr ab.',1),
  ('improvement','E2E-Smoketest neuer Module','Coach-Dashboard, Drill-Analytics, Einwand-Drill, Voice-Sparring und KI-Modelle & Keys wurden live im Preview geprüft.',2)
) AS x(cat,title,description,pos);
