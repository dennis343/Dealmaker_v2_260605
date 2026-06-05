WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.449', now(), 'Aktivitäts-Timeline & Anrufhistorie übersichtlicher · einheitliche CET-Zeitanzeige')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, x.category::changelog_category, x.title, x.description, x.position
FROM v, (VALUES
  ('improvement','Score-Änderungen am gleichen Tag gruppiert','Die Aktivitäts-Timeline fasst mehrere Score-Änderungen vom selben Kalendertag zu einer Zeile zusammen. Per Klick lässt sich die Gruppe aufklappen und alle Einzelpunkte sehen.',1),
  ('improvement','Timeline & Anrufhistorie collapsen','Beide Listen zeigen standardmäßig nur die ersten 10 bzw. die letzten 2 Einträge ausgeklappt. Ältere Einträge lassen sich per Klick einblenden — die Übersicht bleibt schlank.',2),
  ('feature','Folgeaufgabe direkt aus Anruf anlegen','Innerhalb jedes Anruf-Eintrags gibt es jetzt einen Button "Folgeaufgabe / Termin anlegen", der den Aufgaben-Dialog mit dem richtigen Lead vorausfüllt.',3),
  ('fix','Einheitliche mitteleuropäische Zeit','KI-Anruf-Zusammenfassungen und alle Zeitstempel in Notizen, Timeline und Anrufhistorie verwenden jetzt durchgängig Europe/Berlin. Der Versatz von zwei Stunden zwischen Titel und Fußzeile ist behoben.',4)
) AS x(category, title, description, position);