WITH v AS (
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.348', 'Bug-Badge zählt nur offene Einträge', now())
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT id, 'fix', 'Bug-Badge zählt nur offene Einträge',
  'Der Zähler im Admin-Menü neben "Bugs & Feedback" zeigt nur noch Einträge mit Status "Offen".'
FROM v;