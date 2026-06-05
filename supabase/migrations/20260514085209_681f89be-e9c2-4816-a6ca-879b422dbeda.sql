INSERT INTO public.app_versions (version, summary, released_at) VALUES ('0.572', 'Calendly Redirect-URI Whitespace-Fix', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category, 'Calendly Redirect-URI Whitespace-Fix', 'Leerzeichen in APP_ORIGIN/SITE_URL führten zu einer kaputten redirect_uri (https://pvb.eskalator.app /api/...). Der Origin wird jetzt vor jeder Verwendung von Whitespace befreit.', 1
FROM public.app_versions v WHERE v.version = '0.572';