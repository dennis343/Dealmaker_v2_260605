WITH v AS (
  INSERT INTO app_versions (version, headline, intro, summary)
  VALUES ('0.676',
    'Klarere Navigation & Modul-Kennzeichnung',
    'Die Seitenleiste wurde vereinfacht und verständlicher gestaltet – besonders für Nutzer, die feste Strukturen brauchen.',
    'Navigation neu strukturiert: ARBEITEN (Kern-CRM), MODULE (Zusatz-Module mit Badge), AUSWERTUNG. Sparring-Funktionen sind in einem Modul gebündelt.')
  RETURNING id
)
INSERT INTO changelog_entries (version_id, category, title, description, position)
SELECT id, c, t, d, p FROM v, (VALUES
  ('improvement'::changelog_category, 'Navigation aufgeräumt', 'Drei klare Gruppen: ARBEITEN für den Alltag, MODULE für Zusatzfunktionen, AUSWERTUNG für Reports.', 1),
  ('improvement'::changelog_category, 'Module sichtbar gekennzeichnet', 'Jedes Zusatzmodul (Power Dialer, Call-Coach, Sparring, Automationen, Marketing-Analytics) trägt ein „Modul"-Badge – sofort klar, was Kern ist und was Zusatz.', 2),
  ('improvement'::changelog_category, 'Sparring-Modul gebündelt', 'Voice-Sparring, Einwand-Drill, Auswertung und Coach-Dashboard liegen jetzt unter EINER Sidebar-Position mit Tabs auf der Seite – statt vier separater Einträge.', 3),
  ('improvement'::changelog_category, 'Barrierearme Sprache', 'Tooltips beschreiben pro Modul Zweck und Inhalt in einem Satz – verlässlich und vorhersehbar.', 4)
) AS x(c, t, d, p);