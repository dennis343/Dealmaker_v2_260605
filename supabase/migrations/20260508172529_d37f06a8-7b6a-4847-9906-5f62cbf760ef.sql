INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.363', now(), 'Feature: Aufgaben bearbeitbar')
ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'feature'::changelog_category, 'Aufgaben editierbar', 'Klick auf eine Aufgabe öffnet einen Bearbeiten-Dialog (Titel, Beschreibung, Fälligkeit, Zuständig, Status, Priorität, Typ) inkl. Löschen.'
FROM public.app_versions WHERE version = '0.363';