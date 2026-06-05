WITH v AS (
  INSERT INTO public.app_versions (version, headline, intro, summary, released_at)
  VALUES ('0.439', 'Sicheres Fehler-Handling mit Fehler-ID',
          'Wenn doch einmal etwas schiefgeht, siehst du jetzt eine freundliche Meldung mit einer kopierbaren Fehler-ID – damit der Support sofort weiß, was passiert ist.',
          'Robusteres Fehler-Handling in der gesamten App: freundliche Fehlerseiten, automatische Protokollierung, stabilere Server-Funktionen.',
          now())
  ON CONFLICT (version) DO UPDATE SET headline = EXCLUDED.headline, intro = EXCLUDED.intro, summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, benefit, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.benefit, c.description, c.position
FROM v, (VALUES
  ('improvement','Freundliche Fehlerseiten mit Fehler-ID',
   'Statt kryptischer Meldungen siehst du jetzt eine klare Seite mit „Erneut versuchen", „Zur Startseite" und einer Fehler-ID, die du dem Support per Klick kopieren kannst.',
   'Root- und Default-ErrorComponent zeigen Fehler-ID + Copy-Button.', 10),
  ('feature','Automatische Fehlerprotokollierung',
   'Jeder Fehler wird im Hintergrund anonymisiert protokolliert – wir sehen Probleme, bevor du sie melden musst.',
   'Neue Tabelle client_errors, RLS-geschützt; globaler Handler in jeder Route.', 20),
  ('improvement','Stabileres Verhalten in Server-Funktionen',
   'Server-Funktionen geben jetzt einheitliche, sichere Antworten zurück und lassen die App nicht mehr abstürzen.',
   'Neuer withServerErrorHandling-Wrapper für createServerFn-Handler.', 30)
) AS c(category, title, benefit, description, position);
