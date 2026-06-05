WITH v AS (
  INSERT INTO public.app_versions(version, released_at, summary)
  VALUES ('0.411', now(), 'Globaler Zeitraum-Filter in Marketing Analytics')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, c::changelog_category, t, d, p FROM v, (VALUES
  ('improvement','Zentraler Zeitraum-Filter','Übersicht, Funnel, Kampagnen, Matrix und Kosten teilen jetzt einen gemeinsamen Zeitraum-Picker im Analytics-Header. Die Auswahl bleibt beim Wechsel zwischen Tabs erhalten und ist URL-getragen (teilbar).',0)
) AS x(c,t,d,p);