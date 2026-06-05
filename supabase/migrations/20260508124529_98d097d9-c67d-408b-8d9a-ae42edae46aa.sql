INSERT INTO public.app_versions(version, summary) VALUES ('0.331', 'Auth-Konto-Status in Nutzerverwaltung sichtbar; fehlendes Konto für max@eskalator.ag angelegt.') ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT id, 'fix', 'Login-Probleme: Auth-Konto-Status sichtbar',
  'In der Nutzerverwaltung wird jetzt deutlich angezeigt, wenn ein Mitglied noch kein Auth-Konto hat ("Kein Konto"-Badge). So fällt sofort auf, wenn ein Nutzer noch nicht über "Zugangsdaten senden" provisioniert wurde — ohne Auth-Konto schlagen Login und Passwort-vergessen-Mails stillschweigend fehl. Zusätzlich wurde der fehlende Account für max@eskalator.ag angelegt.'
FROM public.app_versions WHERE version='0.331';