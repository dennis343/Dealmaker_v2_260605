INSERT INTO public.app_versions (version, summary, released_at) VALUES ('0.482', 'OAuth-Origin gehärtet (Host-Allowlist + APP_ORIGIN)', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Sicherheit: OAuth-Redirect-URIs gegen Host-Header-Spoofing geschützt',
'Redirect-URIs für Google-, Zoom- und Google-Meet-OAuth werden nicht mehr direkt aus dem Request-Host gebildet. Stattdessen greift eine Allowlist (APP_ORIGIN_ALLOWLIST) bzw. der pinned APP_ORIGIN. Damit ist eine Manipulation des Host-Headers wirkungslos.',
'security'
FROM public.app_versions WHERE version='0.482';