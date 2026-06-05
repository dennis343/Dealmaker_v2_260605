INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.366', now(), 'Live Call Intelligence startet automatisch bei jedem Anruf')
ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'feature', 'Live Call Intelligence läuft bei jedem Anruf mit',
  'Sobald ein Anruf gestartet wird, öffnet sich automatisch ein schwebendes Live-Gesprächsradar mit Emotions- und Closing-Indikatoren, Empfehlungen und Live-Hinweisen. Das Panel ist minimierbar, blockiert die Oberfläche nicht und erlaubt weiterhin Notizen, Aufgaben und alle anderen Funktionen.'
FROM public.app_versions WHERE version = '0.366';