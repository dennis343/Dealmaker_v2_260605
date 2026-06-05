INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.650', now(), 'Mobile-Optimierung: Header, Sparring-Container, Tabellen-Wrapper')
ON CONFLICT (version) DO NOTHING;

WITH v AS (SELECT id FROM public.app_versions WHERE version='0.650')
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, x.cat::changelog_category, x.title, x.description, x.pos FROM v,
(VALUES
  ('improvement','App-Header mobil aufgeraeumt','Breadcrumb bricht nicht mehr aus dem Viewport. Administration-Suffix wird unter 640 px ausgeblendet, Beta-Badge bleibt rechts sichtbar.',1),
  ('fix','Sparring-Seiten ohne horizontalen Scroll auf Mobile','Voice-Sparring, Drill-Analytics, Coach-Dashboard und Neue-Session hatten nackten container ohne Padding - jetzt mx-auto + px-4 sm:px-6.',2),
  ('fix','Tabellen scrollen horizontal statt zu ueberlaufen','Webhook-Log und Knowledge-Base-Tab erhalten overflow-x-auto-Wrapper fuer schmale Viewports.',3)
) AS x(cat,title,description,pos);