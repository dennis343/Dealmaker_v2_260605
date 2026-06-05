WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.493', now(), 'Live-Auswertung übersteht Latenz-Spikes ohne Datenverlust.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'fix', 'Live-Auswertung verliert kein Audio mehr',
  'Bei Timeout, Netzwerkfehler oder Rate-Limit wird der Audio-Chunk jetzt bis zu ~60 Sekunden zwischengespeichert und beim nächsten Versuch nachgeschickt. Zusätzlich startet der Edge-Function-Aufruf bei Spitzen automatisch einen schnellen Retry und der Client wiederholt im Backoff (5–15s), statt 15 Sekunden bis zum nächsten Tick zu warten.'
FROM v;