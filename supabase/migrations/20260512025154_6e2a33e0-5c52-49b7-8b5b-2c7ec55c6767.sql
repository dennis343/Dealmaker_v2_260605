WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.462', now(), 'Pipeline-Phasen: Standard-Call-Typ & Skript pro Phase einstellbar.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature', 'Pipeline-Stages: Standard-Call-Typ & Skript',
  'In den Pipeline-Phasen lassen sich jetzt Standard-Call-Typ (Opening/Setting/Closing/Discovery) und Standard-Skript pro Phase per Klick festlegen. Diese Defaults werden im Call-Setup-Dialog vorausgewählt.',
  1
FROM v;