INSERT INTO public.app_versions (version, summary, released_at) VALUES ('0.481', 'Bugfix Geräteauswahl', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Bugfix: Geräteauswahl im Profil', 'Fehler beim Öffnen der verknüpften Geräte (Audio-Geräte mit leerer ID) behoben.', 'fix'
FROM public.app_versions WHERE version='0.481';