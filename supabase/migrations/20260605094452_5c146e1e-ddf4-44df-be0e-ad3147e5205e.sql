WITH v AS (
  INSERT INTO app_versions (version, released_at, summary, headline, intro)
  VALUES ('0.716', now(),
    'Performance Welle 1: Router intent-preload + Pending-Timings + Power-Dialer lazy tabs',
    'Schnellere Navigation',
    'Sidebar reagiert spürbar schneller; Power-Dialer startet leichter.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, 'improvement'::changelog_category, 'Hover-Preload aktiv',
  'Sidebar-Hover startet das Laden der Zielseite bereits vor dem Klick. Spinner erscheinen nur noch bei tatsächlich spürbarer Wartezeit (>200 ms).',
  'Navigation fühlt sich sofort an.', 0 FROM v
UNION ALL
SELECT v.id, 'improvement'::changelog_category, 'Power-Dialer schlanker',
  'Tabs Kampagnen, Übersicht und Reporting werden erst beim Tab-Wechsel geladen.',
  'Schnellerer Erstaufruf des Moduls Anrufen.', 1 FROM v
ON CONFLICT DO NOTHING;