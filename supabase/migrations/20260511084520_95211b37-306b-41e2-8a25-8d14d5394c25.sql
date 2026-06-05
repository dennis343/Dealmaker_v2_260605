INSERT INTO public.app_versions (version, released_at, summary) VALUES ('0.427', now(), 'Mobile-Optimierung der Automation- und Video-Module');
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT id, 'improvement', 'Mobile-Optimierung Automationen & Video-Dienste', 'Phasen-Automationen, E-Mail-Vorlagen, Video-Integrationen und Stage-Karte sind jetzt mit Touch-Targets, gestapeltem Layout und scrollbaren Tabellen für kleine Screens optimiert.', 1
FROM public.app_versions WHERE version='0.427';