DO $$
DECLARE _vid uuid;
BEGIN
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.318', 'Power Dialer: Pipeline-/Listen-Auswahl + Klingel-Timeout-Auto-Skip', now())
  RETURNING id INTO _vid;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
  (_vid, 'feature', 'Power Dialer: Pipeline-Auswahl', 'Karten in der Pipeline ankreuzen oder ganze Spalten direkt als Dialer-Sitzung starten.', 1),
  (_vid, 'feature', 'Power Dialer: Listen-Auswahl', 'Mehrfachauswahl in der Lead-Liste; Button „Power Dialer (n)" startet die selektierten Leads.', 2),
  (_vid, 'feature', 'Power Dialer: Auto-Modus mit Klingel-Timeout', 'Konfigurierbare Klingelzeit (Default 20s) und Pause zwischen Anrufen; bei Nicht-Annahme wird automatisch zum nächsten Lead gesprungen.', 3);
END $$;