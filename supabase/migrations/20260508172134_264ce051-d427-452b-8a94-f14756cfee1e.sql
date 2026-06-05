INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.361', now(), 'Fix: Admin-Sidebar markiert nur den aktiven Eintrag')
ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'fix'::changelog_category, 'Sidebar-Markierung korrigiert', 'Beim Aufruf von „Telefonie-Audit“ wurde fälschlich auch „Telefonie“ aktiv markiert. Aktivierungs-Logik nutzt jetzt exakte Pfad-Grenzen.'
FROM public.app_versions WHERE version = '0.361';