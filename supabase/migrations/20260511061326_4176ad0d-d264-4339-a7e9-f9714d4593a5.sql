INSERT INTO public.app_versions(version, released_at, summary)
VALUES ('0.397', now(), 'Marketing Analytics: Navigation + Admin-Eintrag freigeschaltet')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM public.app_versions v
CROSS JOIN (VALUES
  ('Marketing Analytics in der Sidebar',
   'Neuer Menüpunkt "Marketing Analytics" unter Sales-Controlling & Reporting öffnet Übersicht, Funnel, Kampagnen, Matrix, Kosten und Webhook-Log.',
   0),
  ('Marketing-Integrationen im Admin',
   'Neuer Admin-Bereich "Marketing-Integrationen" für Meta CAPI, GA4, Google Ads, LinkedIn-Token und Webhook-Secrets.',
   1)
) AS t(title, description, pos)
WHERE v.version = '0.397';