WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.328', now(), 'Bug-Reports: Mehrfachauswahl & Sammelaktionen')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'feature', 'Sammelaktionen für Bug-Reports',
'In der Bug-Report-Übersicht (Verwaltung → Bugs & Feedback) lassen sich jetzt mehrere Meldungen per Checkbox auswählen. Über die erscheinende Aktionsleiste kann der Status für alle ausgewählten Einträge auf einmal geändert oder die Auswahl gemeinsam gelöscht werden.'
FROM v;