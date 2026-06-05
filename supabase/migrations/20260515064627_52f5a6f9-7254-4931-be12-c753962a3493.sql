
DROP POLICY IF EXISTS roles_select ON public.roles;
CREATE POLICY roles_select ON public.roles
FOR SELECT
USING (
  auth.uid() IS NOT NULL
  AND (
    organization_id IS NULL
    OR public.is_org_member(organization_id)
  )
);

DROP POLICY IF EXISTS call_rec_obj_insert ON storage.objects;
CREATE POLICY call_rec_obj_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'call-recordings'
  AND auth.uid() IS NOT NULL
  AND (storage.foldername(name))[2] = auth.uid()::text
  AND public.is_org_member(((storage.foldername(name))[1])::uuid)
);

DROP POLICY IF EXISTS call_rec_obj_delete ON storage.objects;
CREATE POLICY call_rec_obj_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'call-recordings'
  AND EXISTS (
    SELECT 1 FROM public.call_recordings cr
    WHERE cr.storage_path = storage.objects.name
      AND public.is_org_member(cr.organization_id)
      AND (
        cr.user_id = auth.uid()
        OR public.has_permission('view_all_calls', cr.organization_id)
        OR public.is_team_lead_for(cr.user_id, cr.organization_id)
      )
  )
);

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary, headline, intro)
  VALUES (
    '0.605',
    now(),
    'Sicherheits-Hardening: Calendly-Webhook fail-closed, Rollen-Read auth-pflichtig, Call-Recording Storage-Policies.',
    'Sicherheits-Update 0.605',
    'Engere Webhook- und Storage-Policies — verhindert Fake-Leads über Calendly und schließt anonymen Lesezugriff auf den Berechtigungskatalog.'
  )
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'security'::changelog_category, t.title, t.description, t.position
FROM v, (VALUES
  ('Calendly-Webhook lehnt unsignierte Requests ab',
   'Wenn kein Signing-Key konfiguriert ist, antwortet der Endpoint mit 503 statt blind zu akzeptieren — verhindert Fake-Leads über den öffentlichen Webhook.', 1),
  ('Rollen-Katalog nicht mehr für Gäste lesbar',
   'System-Rollen sind jetzt nur für eingeloggte Nutzer sichtbar. Anonyme Besucher können das Berechtigungsmodell nicht mehr enumerieren.', 2),
  ('Call-Recording Storage-Policies vollständig',
   'Uploads sind explizit auf den eigenen Benutzer-Ordner & seine Org beschränkt. Löschungen folgen denselben Regeln wie die DB-Tabelle.', 3)
) AS t(title, description, position)
ON CONFLICT DO NOTHING;
