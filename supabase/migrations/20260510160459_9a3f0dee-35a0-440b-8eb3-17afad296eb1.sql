ALTER TABLE public.user_connections
  ADD COLUMN IF NOT EXISTS google_oauth_refresh_token text,
  ADD COLUMN IF NOT EXISTS google_oauth_access_token text,
  ADD COLUMN IF NOT EXISTS google_oauth_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS google_oauth_scope text,
  ADD COLUMN IF NOT EXISTS google_oauth_email text,
  ADD COLUMN IF NOT EXISTS imap_password_encrypted text,
  ADD COLUMN IF NOT EXISTS smtp_username text,
  ADD COLUMN IF NOT EXISTS smtp_password_encrypted text,
  ADD COLUMN IF NOT EXISTS last_test_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_test_imap_ok boolean,
  ADD COLUMN IF NOT EXISTS last_test_smtp_ok boolean,
  ADD COLUMN IF NOT EXISTS last_test_imap_message text,
  ADD COLUMN IF NOT EXISTS last_test_smtp_message text;

CREATE TABLE IF NOT EXISTS public.oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  provider text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes')
);
ALTER TABLE public.oauth_states ENABLE ROW LEVEL SECURITY;
CREATE POLICY "no_client_access_oauth_states" ON public.oauth_states FOR ALL USING (false) WITH CHECK (false);

WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.382', 'Google OAuth + Verbindungstest für persönliche Postfächer', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category,
  'Google OAuth + Verbindungstest',
  'Persönliche Postfächer können per Google OAuth verbunden werden. Neuer "Verbindung testen"-Button prüft IMAP/SMTP-Erreichbarkeit und zeigt das Ergebnis im Profil.',
  0
FROM v
ON CONFLICT DO NOTHING;