WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.492', now(), 'Mikrofon wird nach Anrufende freigegeben.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'fix', 'Mikrofon wird nach Anrufende freigegeben',
  'Die Live-Spracherkennung startete sich nach „Beenden" selbst neu, wodurch die Browser-Anzeige „Tab benutzt das Mikrofon" dauerhaft aktiv blieb. Recorder und Spracherkennung werden jetzt sauber abgebaut.'
FROM v;