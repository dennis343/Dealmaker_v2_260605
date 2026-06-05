INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.360', now(), 'Fix: Teams-Verwaltung – Teamleitung-Auswahl & Fehlermeldungen')
ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'fix'::changelog_category, 'Teams-Verwaltung repariert', 'Teamleitung-Auswahl lädt jetzt aktive Org-Mitglieder mit Profilnamen; klare Fehlermeldungen bei „Anlegen“.'
FROM public.app_versions WHERE version = '0.360';