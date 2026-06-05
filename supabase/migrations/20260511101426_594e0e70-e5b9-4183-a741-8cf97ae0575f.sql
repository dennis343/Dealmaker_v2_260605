CREATE TABLE IF NOT EXISTS public.api_key_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  api_client_id uuid REFERENCES public.api_clients(id) ON DELETE SET NULL,
  user_id uuid,
  event text NOT NULL CHECK (event IN ('created','viewed','copied','downloaded','revoked','list_viewed','revoke_failed')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_key_audit_org_created
  ON public.api_key_audit_log(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_key_audit_client
  ON public.api_key_audit_log(api_client_id);

ALTER TABLE public.api_key_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "api_key_audit read for managers" ON public.api_key_audit_log;
CREATE POLICY "api_key_audit read for managers"
ON public.api_key_audit_log
FOR SELECT
TO authenticated
USING (
  public.is_org_member(organization_id)
  AND (
    public.has_permission('manage_api', organization_id)
    OR public.has_permission('manage_system_settings', organization_id)
    OR public.has_permission('all', organization_id)
  )
);

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.442', now(), 'API-Schlüssel: Widerruf-Bestätigung & Audit-Log')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, 'feature', 'API-Schlüssel widerrufen & Audit-Log',
'Du kannst alte API-Schlüssel jetzt sicher widerrufen — mit Sicherheitsabfrage und einem deutlichen Status (Aktiv / Widerrufen / Fehler), damit nie wieder ein "leerer" Schlüssel weiterläuft. Jede sicherheitsrelevante Aktion (Anlegen, Anzeigen, Kopieren, Herunterladen, Widerrufen) wird mit Nutzer und Zeitstempel im neuen Audit-Log unter "API & Webhooks" protokolliert.',
'Volle Nachvollziehbarkeit, wer wann welchen API-Schlüssel angelegt, gesehen oder widerrufen hat — ein Muss für Compliance und Sicherheits-Audits.',
1 FROM v;