WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.415','Admin-Navigation verschlankt & mobil', now())
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Admin-Navigation übersichtlicher',
'Sechs Cluster auf fünf reduziert, alle Telefonie-Themen (Konfiguration, Audit, Call Intelligence, Aufnahme-Regeln, Fonio) zu einer klappbaren Gruppe zusammengeführt, doppelten "Gekoppelte Geräte"-Eintrag entfernt. Mobil neuer Sheet-Drawer mit Menü-Button und sichtbarem aktuellem Bereich.', 1 FROM v;