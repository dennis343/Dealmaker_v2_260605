WITH v AS (
  INSERT INTO public.app_versions (version, summary, headline, released_at)
  VALUES (
    '0.652',
    'Drei Bugfixes aus älteren Reports: Feature-Tour CTA, Plan-Feld schreibgeschützt, Aktionen-Spalte in Leads sichtbar.',
    'Bugfixes aus Reports',
    now()
  )
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary, headline = EXCLUDED.headline
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position) VALUES
  ((SELECT id FROM v), 'fix', 'Feature-Tour bricht beim CTA nicht mehr ab', 'Klick auf "… öffnen" navigiert jetzt UND springt zum nächsten Schritt, statt die Tour zu schließen.', 0),
  ((SELECT id FROM v), 'fix', 'Plan-Feld in Administration → Instanz schreibgeschützt', 'Wird vom aktiven Abo gesteuert und kann nicht mehr versehentlich überschrieben werden.', 1),
  ((SELECT id FROM v), 'fix', 'Aktionen-Spalte in Leads bleibt sichtbar', 'Anrufen- und Bearbeiten-Buttons sind als sticky-Spalte beim horizontalen Scrollen auf schmalen Bildschirmen immer erreichbar.', 2);