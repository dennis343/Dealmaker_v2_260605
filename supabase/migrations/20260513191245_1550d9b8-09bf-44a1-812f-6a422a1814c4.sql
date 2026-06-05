INSERT INTO public.app_versions (version, released_at, summary) VALUES ('0.533', now(), 'Passwort-Reset mit aktiver 2FA') ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'fix', 'Passwort-Reset mit aktiver 2FA', 'Beim Zurücksetzen des Passworts mit aktivierter Zwei-Faktor-Authentifizierung wird jetzt nach dem 6-stelligen Code aus der Authenticator-App gefragt (AAL2 step-up). Vorher schlug das Setzen mit "AAL2 session is required" fehl.'
FROM public.app_versions WHERE version = '0.533';