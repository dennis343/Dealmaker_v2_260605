INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'feature', 'Deploy & Publish-Panel', 'Neue Admin-Seite zeigt Frontend/Backend-Versionsabgleich, Webhook- und API-Health sowie direkten Link zum Lovable Publish.'
FROM public.app_versions WHERE version = '0.310';