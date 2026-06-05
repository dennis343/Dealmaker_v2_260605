INSERT INTO public.app_versions(version, released_at, summary)
VALUES ('0.400', now(), 'Marketing Analytics Stufe B (3/4): Kampagnen-Drilldown mit Spend, CPL/CPW')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM public.app_versions v
CROSS JOIN (VALUES
  ('Kampagnen-Drilldown',
   'Neue Seite /analytics/campaigns mit drei Drill-Ebenen: utm_source → utm_campaign → utm_content/term. Klick auf eine Zeile drillt eine Stufe tiefer, Breadcrumb führt zurück.',
   0),
  ('Spend, CPL und CPW pro Stufe',
   'Manueller Spend wird je Quelle/Kampagne aufgeschlüsselt; Cost-per-Lead und Cost-per-Won werden je Zeile berechnet.',
   1)
) AS t(title, description, pos)
WHERE v.version = '0.400';