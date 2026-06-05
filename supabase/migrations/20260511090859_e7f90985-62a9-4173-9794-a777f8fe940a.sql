
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'feature', 'Sende-Fenster (Quiet Hours) für Automationen',
 'Pro Automation kann ein erlaubtes Sende-Fenster und Wochentags-Regel gesetzt werden. Außerhalb des Fensters wird die Ausführung automatisch auf den nächsten erlaubten Zeitpunkt verschoben.', 1
FROM public.app_versions WHERE version='0.432'
ON CONFLICT DO NOTHING;
