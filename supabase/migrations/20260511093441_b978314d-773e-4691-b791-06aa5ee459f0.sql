WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.434', now(), 'Bugfix Webhook-Token-Rotation')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'fix', 'Marketing-Webhook-Token: Rotation gefixt',
       'Token wird jetzt zuverlässig erzeugt (node:crypto randomBytes), serverseitig geloggt und defensiv im UI ausgewertet. Token wird weiterhin nur einmalig angezeigt.'
FROM v;