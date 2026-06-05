WITH v AS (
  INSERT INTO app_versions (version, released_at, summary, headline, intro)
  VALUES ('0.717', now(),
    'Performance Welle 3: Pipeline-Karten React.memo + Authenticated-Overlays lazy',
    'Pipeline & App-Start schneller',
    'Drag/Drop in der Pipeline rendert nur noch betroffene Karten; nicht-kritische Overlays werden erst bei Bedarf geladen.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, 'improvement'::changelog_category, 'Pipeline-Drag spürbar flüssiger',
  'Pipeline-Karten werden memoisiert und re-rendern nur, wenn sich tatsächlich für die Karte sichtbare Felder ändern. Drag & Drop und Stage-Wechsel triggern keinen Full-Board-Rerender mehr.',
  'Flüssigere Pipeline auch mit vielen Leads.', 0 FROM v
UNION ALL
SELECT v.id, 'improvement'::changelog_category, 'App-Start ohne Overlay-Ballast',
  'Feedback-Widget, Feature-Tour, Demo-User-Tour und Areas-Übersicht werden lazy geladen — erst wenn der Nutzer sie öffnet bzw. die Bedingung erfüllt ist.',
  'Erste Seite nach dem Login wird schneller interaktiv.', 1 FROM v
ON CONFLICT DO NOTHING;