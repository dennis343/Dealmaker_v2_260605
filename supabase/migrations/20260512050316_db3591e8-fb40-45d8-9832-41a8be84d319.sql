INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.489', now(), 'Outlet-Routing-Fix für Automationen, Calls und Lead-Detail – Unterseiten werden jetzt korrekt angezeigt.')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT id, 'fix'::changelog_category,
       'Unterseiten in Automationen, Calls & Lead-Detail wieder erreichbar',
       'Drei Eltern-Routen (/automations, /calls, /leads/:id) haben ihre Unter-Routen (E-Mail-Vorlagen, Call-Detail, Call-Session) durch ihren eigenen Inhalt überdeckt. Jetzt wird je nach URL die richtige Unterseite gerendert.',
       'Direktlinks zu E-Mail-Vorlagen, einzelnen Call-Aufnahmen und Call-Sessions im Lead funktionieren wieder.'
FROM public.app_versions WHERE version='0.489';