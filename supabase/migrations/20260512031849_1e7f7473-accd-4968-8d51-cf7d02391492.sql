
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.467', now(), 'KI-Skript-Generator aus Top-Calls')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM v, (VALUES
  ('KI-Skript aus Top-Calls', 'Über „Aus Top-Calls" generiert die KI ein neues Skript aus den Transkripten deiner letzten gewonnenen Telefonate — mit 4–7 Sektionen, Trigger-Phrasen und Merge-Feldern.', 0),
  ('Vorschläge landen als Draft', 'Der KI-Vorschlag wird als Draft-Skript v1 angelegt — du prüfst, passt an und veröffentlichst dann selbst.', 1),
  ('Skript-Typ wählbar', 'Setting / Closing / Discovery / Custom — die KI passt Tonalität und Phasen an den gewählten Skript-Typ an.', 2)
) AS t(title, description, pos);
