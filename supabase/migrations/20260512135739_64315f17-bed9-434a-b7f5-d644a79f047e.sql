WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.531', 'Demo-Tour als schwebendes Panel mit Minimieren-Button, Demo-User auf Lesen + Demo-Daten beschränkt, neuer Vertriebsanfrage-Button im Demo-Banner.', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement','Demo-Tour: schwebendes Panel & Minimieren','Die geführte Demo-Tour verdeckt nicht mehr den gesamten Bildschirm. Sie erscheint als kleines Panel rechts unten (mobil als Bottom-Sheet) und kann jederzeit minimiert werden, sodass Demo-User die App im Hintergrund frei erkunden können.',1),
  ('improvement','Demo-User: nur Lesen + Demo-Daten sichtbar','Demo-User sehen ausschließlich für die Demo markierte Beispiel-Leads und können keine echten Daten anlegen, ändern oder löschen. Admin-Bereiche wie Skripte, Scoring, Teams oder API sind für Demo-User vollständig ausgeblendet.',2),
  ('feature','Vertriebsanfrage aus Demo-Modus','Im Demo-Banner gibt es einen neuen Button „Ich will auch sowas", über den Demo-User direkt eine Vertriebsanfrage senden können.',3)
) AS c(category, title, description, position);