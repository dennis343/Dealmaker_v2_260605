INSERT INTO public.app_versions(version, summary, released_at)
VALUES ('0.365', 'Benutzerhandbuch & Onboarding', now()) ON CONFLICT DO NOTHING;
INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT id, 'feature'::changelog_category, 'Benutzerhandbuch & Onboarding',
'Neue Seite /help mit Onboarding-Checkliste (Profil, E-Mail, Telefonie, Gerät, 2FA) und Erklärungen zu allen Hauptfunktionen.'
FROM public.app_versions WHERE version = '0.365';