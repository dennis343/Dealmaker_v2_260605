
WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.381', 'Persönliche Verbindungen für E-Mail und Telefonie', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature', 'Persönliche Verbindungen verfügbar',
  'Im Profil unter „Verbindungen" können Nutzer jetzt ihr E-Mail-Postfach (Microsoft 365, Google, IMAP) sowie ihre Telefonie-Durchwahl selbst hinterlegen. OAuth-Login und IMAP-Passwort-Vault folgen.',
  0
FROM v;
