WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.460', now(), 'Sicherere KI-Sektionswechsel im Live-Skript & Live-Validierung der Merge-Felder im Editor')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement'::text, 'KI-Sektionswechsel mit Konfidenz',
   'Das Live-Skript wechselt nur noch bei klarer Konfidenz und mit 4-Sekunden-Hysterese die Sektion. Bei Unsicherheit wird stattdessen ein Hinweis „Mögliche Sektion: …" eingeblendet, den du per Klick bestätigen oder verwerfen kannst.', 1),
  ('improvement'::text, 'Live-Validierung im Skript-Editor',
   'Defekte oder leere Platzhalter ({{ }}, {{kein.feld}}) werden direkt unter der Textarea markiert. Unbekannte Merge-Felder zeigen, woher die Daten kommen müssen (Lead-Spalte oder Custom-Field). Speichern ist bei Syntax-Fehlern blockiert.', 2)
) c(category, title, description, position);