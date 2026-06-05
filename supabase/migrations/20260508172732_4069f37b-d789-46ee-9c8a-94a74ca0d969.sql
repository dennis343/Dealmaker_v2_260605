INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT id, 'feature'::changelog_category, 'Globale Suche erweitert',
'Durchsucht jetzt auch Notizen und Aufgaben, immer Live-Daten (kein Cache), schnell durch Debouncing und parallele Abfragen.'
FROM public.app_versions WHERE version = '0.364';