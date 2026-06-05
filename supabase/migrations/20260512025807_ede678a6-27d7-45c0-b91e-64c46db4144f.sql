WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.463', now(), 'Live-Coach-Hinweise im Teleprompter: KI gibt während des Calls kurze, situative Tipps.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature', 'Live-Coach im Teleprompter',
  'Während des Calls blendet die KI alle ~15 s kontextbasierte Tipps ein (z. B. „Pause machen", „Preis-Anker setzen", „Frage spiegeln") — abhängig vom letzten Kunden-Sprech und der aktuellen Skript-Sektion. Ein-/Ausschaltbar pro Call. EU AI Act-konform: Wirkungseinschätzung, keine Diagnosen.',
  1
FROM v;