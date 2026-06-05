WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.435', now(), 'Tastatur-Bedienung in Lead-Dialogen')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'improvement', 'Lead-Dialoge: Tab-Navigation & Enter speichert',
       'Neue und bestehende Leads lassen sich jetzt vollständig per Tastatur erfassen: Tab springt in logischer Reihenfolge zwischen allen Feldern, das erste Feld erhält automatisch den Fokus, und Enter im letzten Feld speichert direkt. Browser-Autofill (Vor-/Nachname, E-Mail, Telefon, Land) wird unterstützt.'
FROM v;