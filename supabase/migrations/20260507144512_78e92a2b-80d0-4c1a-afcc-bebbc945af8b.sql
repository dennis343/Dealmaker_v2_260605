WITH new_v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.315', now(), 'Auth-E-Mails aktiv & Admin-Passwortverwaltung')
  ON CONFLICT (version) DO UPDATE SET released_at = EXCLUDED.released_at
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, c::changelog_category, t, d FROM new_v, (VALUES
  ('feature','Auth-E-Mails über Lovable Cloud','Branded React-Email-Vorlagen (Recovery, Signup, Magic Link, Invite, E-Mail-Wechsel, Re-Auth) sind nun aktiv. Passwort-Reset-Mails werden über notify.beleg.eskalator.ag ausgeliefert.'),
  ('feature','Admin: Passwort direkt setzen','Admins mit manage_users können im Admin-Dashboard ein neues Passwort vergeben (legt bei Bedarf das Auth-Konto automatisch an).'),
  ('feature','Admin: Zugangsdaten per E-Mail','„Zugangsdaten senden" erzeugt ein temporäres Passwort und sendet es als gebrandete E-Mail.'),
  ('feature','Admin: Reset-Link senden','Admins können einen Passwort-Reset-Link per E-Mail an einen Nutzer auslösen.'),
  ('improvement','Audit-Trail','admin.password_set, admin.password_reset_sent, admin.credentials_sent werden geloggt.')
) AS x(c,t,d);