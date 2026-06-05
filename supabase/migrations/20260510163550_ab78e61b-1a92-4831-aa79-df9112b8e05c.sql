
ALTER TABLE public.user_connections
  ADD COLUMN IF NOT EXISTS last_sync_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_sync_status text,
  ADD COLUMN IF NOT EXISTS last_sync_error text,
  ADD COLUMN IF NOT EXISTS last_sync_processed integer,
  ADD COLUMN IF NOT EXISTS last_sync_matched integer,
  ADD COLUMN IF NOT EXISTS imap_password_enc_version smallint,
  ADD COLUMN IF NOT EXISTS smtp_password_enc_version smallint;

CREATE TABLE IF NOT EXISTS public.email_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'running',
  processed_count integer NOT NULL DEFAULT 0,
  matched_count integer NOT NULL DEFAULT 0,
  error_message text,
  trigger text NOT NULL DEFAULT 'manual'
);
ALTER TABLE public.email_sync_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_sync_runs_select" ON public.email_sync_runs FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission('manage_users', organization_id));
CREATE INDEX IF NOT EXISTS idx_email_sync_runs_user ON public.email_sync_runs(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.email_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  sync_run_id uuid REFERENCES public.email_sync_runs(id) ON DELETE SET NULL,
  external_uid text,
  message_id text,
  from_email text,
  from_name text,
  subject text,
  received_at timestamptz,
  matched_contact_id uuid,
  matched_deal_id uuid,
  matched boolean NOT NULL DEFAULT false,
  snippet text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, message_id)
);
ALTER TABLE public.email_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_email_messages_select" ON public.email_messages FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_permission('view_all_calls', organization_id));
CREATE INDEX IF NOT EXISTS idx_email_messages_user ON public.email_messages(user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_messages_org ON public.email_messages(organization_id, received_at DESC);

WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.383', 'Mail-Sync, Lead-Matching nach Absender, verschlüsselte Postfach-Passwörter', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category,
  'Postfach-Synchronisierung & Verschlüsselung',
  'IMAP/SMTP-Passwörter werden jetzt serverseitig verschlüsselt gespeichert. Neuer Sofort-Sync ordnet eingehende Mails per Absender automatisch passenden Leads zu und zeigt das Ergebnis im Profil unter „Verbindungen“.',
  0
FROM v
ON CONFLICT DO NOTHING;
