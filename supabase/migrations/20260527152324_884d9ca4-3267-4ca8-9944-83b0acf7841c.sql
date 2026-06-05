WITH v AS (
  INSERT INTO app_versions (version, headline, intro, summary)
  VALUES ('0.677',
    'Anrufer werden zuverlässig erkannt',
    'Eingehende Anrufe öffnen jetzt automatisch die passende Kontaktkarte – auf Desktop, Android und iOS.',
    'Robuste Telefonnummern-Erkennung über E.164, lokale Schreibweise und Suffix-Match. Neue Auto-Öffnen-Logik beim ersten Klingeln.')
  RETURNING id
)
INSERT INTO changelog_entries (version_id, category, title, description, position)
SELECT id, c, t, d, p FROM v, (VALUES
  ('improvement'::changelog_category, 'Format-tolerante Anrufer-Erkennung', 'Egal ob Kontakt als „+49 30 1234567" oder „030 1234567" gespeichert ist – beim eingehenden Anruf erkennt das System den Kontakt zuverlässig (E.164, lokale Schreibweise, Suffix-Match auf die letzten 9 Ziffern).', 1),
  ('feature'::changelog_category, 'Kontaktkarte öffnet automatisch', 'Beim ersten Klingeln öffnet das System die passende Lead-Karte – sofort, ohne Klick. Funktioniert auf Desktop und im mobilen PWA (Android/iOS), solange die App im Vordergrund läuft.', 2),
  ('improvement'::changelog_category, 'Selbstheilende Anrufhistorie', 'Wird ein Kontakt erst client-seitig erkannt, ergänzt das System die Anruf-Historie nachträglich – die Verknüpfung bleibt dauerhaft erhalten.', 3),
  ('improvement'::changelog_category, 'Klare Rückmeldung im Toast', 'Der Anruf-Toast zeigt jetzt, ob der Kontakt erkannt wurde oder unbekannt ist – und bietet weiterhin den manuellen „Lead öffnen"-Button als Fallback.', 4)
) AS x(c, t, d, p);