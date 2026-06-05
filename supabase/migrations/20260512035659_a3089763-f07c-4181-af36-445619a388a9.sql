-- v0.476: Security hardening pass 2

DROP POLICY IF EXISTS call_rec_obj_no_client_insert ON storage.objects;
DROP POLICY IF EXISTS call_rec_obj_no_client_update ON storage.objects;
DROP POLICY IF EXISTS call_rec_obj_no_client_delete ON storage.objects;

DROP POLICY IF EXISTS feedback_storage_select ON storage.objects;
DROP POLICY IF EXISTS feedback_storage_delete ON storage.objects;
DROP POLICY IF EXISTS feedback_storage_insert ON storage.objects;

CREATE POLICY feedback_storage_select ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'feedback-attachments'
  AND EXISTS (
    SELECT 1 FROM public.feedback_items fi
    WHERE fi.id::text = (storage.foldername(name))[1]
      AND (fi.reporter_id = auth.uid()
           OR public.has_permission('manage_system_settings', fi.organization_id))
  )
);

CREATE POLICY feedback_storage_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'feedback-attachments'
  AND EXISTS (
    SELECT 1 FROM public.feedback_items fi
    WHERE fi.id::text = (storage.foldername(name))[1]
      AND (fi.reporter_id = auth.uid()
           OR public.has_permission('manage_system_settings', fi.organization_id))
  )
);

CREATE POLICY feedback_storage_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'feedback-attachments'
  AND EXISTS (
    SELECT 1 FROM public.feedback_items fi
    WHERE fi.id::text = (storage.foldername(name))[1]
      AND fi.reporter_id = auth.uid()
  )
);

DROP POLICY IF EXISTS call_rec_obj_select ON storage.objects;
CREATE POLICY call_rec_obj_select ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'call-recordings'
  AND EXISTS (
    SELECT 1 FROM public.call_recordings cr
    WHERE cr.storage_path = name
      AND public.is_org_member(cr.organization_id)
      AND (cr.user_id = auth.uid()
           OR public.has_permission('view_all_calls', cr.organization_id)
           OR public.is_team_lead_for(cr.user_id, cr.organization_id))
  )
);

DROP POLICY IF EXISTS shc_select ON public.system_health_checks;
CREATE POLICY shc_select ON public.system_health_checks
FOR SELECT TO authenticated
USING (
  auth.uid() IS NOT NULL
  AND (organization_id IS NULL OR public.is_org_member(organization_id))
);

-- Changelog v0.476
DO $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.476', now(), 'Sicherheits-Hardening: Storage-Policies, Org-Scoping, Anon-Reads')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;

  INSERT INTO public.changelog_entries (version_id, category, title, description)
  VALUES
    (v_id, 'security', 'Storage-Policies gehärtet',
     'Negativ-Filter auf storage.objects entfernt; Feedback-Anhänge strikt org-skopiert; Call-Recordings nur für angemeldete Org-Mitglieder lesbar.'),
    (v_id, 'security', 'System-Health nicht mehr anonym lesbar',
     'Globale System-Health-Checks erfordern jetzt Anmeldung.');
END $$;
