WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.354', now(), 'Live-Gesprächsradar: härteres Coaching, Fallbacks, Notiz-/PDF-Export, RLS-Härtung')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement'::text, 'Coaching-Hinweise präziser', 'Empfehlungen und Beispielsätze sind jetzt strikt 1 Satz, mit harter Längenbegrenzung und EU-AI-Act-konformer Wirkungseinschätzung statt Emotionsdiagnose.', 1),
  ('improvement'::text, 'Robustes Fehler-Handling', 'Bei Timeout, Rate-Limit oder fehlender Auswertung liefert der Server jetzt einen Fallback-Snapshot mit Hinweistext; die Oberfläche zeigt Fehlerbadge, übersprungene Chunks und „letzte Auswertung vor X s".', 2),
  ('security'::text, 'Berechtigungen Snapshots gehärtet', 'Snapshots können nur noch von Admins gelöscht werden (DSGVO-Erasure); kein Update durch Clients. Indizes für schnellere Audit-Abfragen ergänzt.', 3),
  ('feature'::text, 'Als Notiz übernehmen', 'Live-Sitzung lässt sich mit einem Klick als strukturierte Notiz an den Lead anhängen.', 4),
  ('feature'::text, 'PDF-Export der Sitzung', 'Live-Gesprächsradar-Sitzungen können als PDF mit KPI-Mittelwerten, Empfehlungs-Timeline und Transkript exportiert werden.', 5)
) AS c(category, title, description, position);