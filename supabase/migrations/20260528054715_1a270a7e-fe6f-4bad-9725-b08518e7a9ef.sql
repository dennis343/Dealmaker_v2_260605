WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.683', now(), 'Automatischer Terminologie-Audit: scannt die gesamte Oberfläche auf veraltete Bezeichnungen und liefert einen In-App-Bericht plus CI-Check.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature','Terminologie-Audit als Admin-Seite','Neue Seite unter Administration > Betrieb > Terminologie-Audit zeigt alle Stellen in der App, an denen noch alte Begriffe verwendet werden – inklusive Datei, Zeile und Empfehlung für die korrekte Bezeichnung.',1),
  ('feature','CI-Schutz gegen veraltete Begriffe','Neues npm-Skript audit:terminology:ci scannt das Repository und beendet sich mit Fehlercode, sobald verbotene Bezeichnungen in user-sichtbarem Text auftauchen. So bleibt der Sprachgebrauch projektweit konsistent.',2),
  ('improvement','Filterbarer Bericht nach Regel und Schweregrad','Treffer lassen sich nach Regel, Datei, Text und Schweregrad (Fehler vs. Warnung in Kommentaren) filtern – ideal für gezieltes Aufräumen.',3)
) AS c(category,title,description,position)
ON CONFLICT DO NOTHING;
