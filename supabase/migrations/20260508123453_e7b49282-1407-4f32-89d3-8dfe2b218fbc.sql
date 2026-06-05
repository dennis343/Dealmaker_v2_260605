WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.330', now(), 'Pipeline überarbeitet: Kanban + Listenansicht, Phasen-Verwaltung, Vertriebs-Infos')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'feature', 'Pipeline komplett überarbeitet',
'Die Pipeline-Ansicht wurde grundlegend neu gestaltet:
- Umschalter zwischen Kanban-Karten und Listenansicht (Auswahl bleibt gespeichert)
- Phasen-Verwaltung direkt aus der Pipeline: Phasen anlegen, umbenennen, einfärben, sortieren, als Won/Lost markieren oder löschen
- Karten zeigen jetzt vertrieblich relevante Infos: Score-Punkte mit Farb-Indikator, Schuldenbetrag, Land, Dringlichkeit (mit Flammen-Symbol bei hoch/kritisch), Telefon-/E-Mail-Status mit Versuchszähler, nächste Aktion (rot wenn überfällig)
- Phasenkopf zeigt Anzahl Leads + Schulden-Summe pro Phase
- Listenansicht: sortierbare Spalten (Score, Schulden, Land, Dringlichkeit, Versuche, nächste Aktion, letzter Kontakt), Phase per Inline-Dropdown änderbar, direkter Lead-Link
- Click auf Lead-Name öffnet Detailseite (vorher kein Link)'
FROM v;