
-- 1) PRIVILEGE_ESCALATION: organization_addons UPDATE auf Admins beschränken
DROP POLICY IF EXISTS "members update org addon" ON public.organization_addons;
CREATE POLICY "admins update org addon"
ON public.organization_addons
FOR UPDATE
USING (
  is_org_member(organization_id) AND (
    has_permission('manage_billing'::text, organization_id)
    OR has_permission('manage_organization'::text, organization_id)
    OR has_permission('all'::text, organization_id)
  )
)
WITH CHECK (
  is_org_member(organization_id) AND (
    has_permission('manage_billing'::text, organization_id)
    OR has_permission('manage_organization'::text, organization_id)
    OR has_permission('all'::text, organization_id)
  )
);

-- 2) CROSS_TENANT_DATA_EXPOSURE: feedback_items / feedback_attachments org-scoped
DROP POLICY IF EXISTS "fi_select_own_or_admin" ON public.feedback_items;
DROP POLICY IF EXISTS "fi_update_admin"        ON public.feedback_items;
DROP POLICY IF EXISTS "fi_delete_admin"        ON public.feedback_items;

CREATE POLICY "fi_select_own_or_admin"
ON public.feedback_items
FOR SELECT
USING (
  reporter_id = auth.uid()
  OR (
    is_org_member(organization_id)
    AND has_permission('manage_system_settings'::text, organization_id)
  )
);

CREATE POLICY "fi_update_admin"
ON public.feedback_items
FOR UPDATE
USING (
  is_org_member(organization_id)
  AND has_permission('manage_system_settings'::text, organization_id)
)
WITH CHECK (
  is_org_member(organization_id)
  AND has_permission('manage_system_settings'::text, organization_id)
);

CREATE POLICY "fi_delete_admin"
ON public.feedback_items
FOR DELETE
USING (
  is_org_member(organization_id)
  AND has_permission('manage_system_settings'::text, organization_id)
);

DROP POLICY IF EXISTS "fa_select_owner_or_admin" ON public.feedback_attachments;
DROP POLICY IF EXISTS "fa_delete_admin_or_owner" ON public.feedback_attachments;

CREATE POLICY "fa_select_owner_or_admin"
ON public.feedback_attachments
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.feedback_items fi
    WHERE fi.id = feedback_attachments.feedback_id
      AND (
        fi.reporter_id = auth.uid()
        OR (
          public.is_org_member(fi.organization_id)
          AND public.has_permission('manage_system_settings'::text, fi.organization_id)
        )
      )
  )
);

CREATE POLICY "fa_delete_admin_or_owner"
ON public.feedback_attachments
FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.feedback_items fi
    WHERE fi.id = feedback_attachments.feedback_id
      AND (
        fi.reporter_id = auth.uid()
        OR (
          public.is_org_member(fi.organization_id)
          AND public.has_permission('manage_system_settings'::text, fi.organization_id)
        )
      )
  )
);

-- 3) REALTIME: explicit allowlist + deny-by-default ist bereits gegeben, aber wir machen
-- es robuster, indem wir Postgres-Change-Topics auf authentifizierte User beschränken
-- und nur erlaubten Broadcast-Pattern Zugriff geben.
DROP POLICY IF EXISTS "authenticated_can_read_own_topic" ON realtime.messages;
CREATE POLICY "authenticated_can_read_own_topic"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  realtime.topic() LIKE ('user:'         || (auth.uid())::text || '%')
  OR realtime.topic() LIKE ('notifications:' || (auth.uid())::text || '%')
  OR realtime.topic() LIKE ('notif-'         || (auth.uid())::text || '%')
);

-- Changelog-Eintrag
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.475', now(), 'Security-Härtung: Add-on-Selbstaktivierung & Cross-Tenant-Feedback geschlossen')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'security'::changelog_category,
  'Mehrere Sicherheitslücken geschlossen (RLS & OAuth)',
  'Add-ons können nicht mehr von beliebigen Org-Mitgliedern eigenmächtig aktiviert werden – nur Admins mit „Abrechnung verwalten" / „Organisation verwalten". Bug- & Feedback-Einträge sind jetzt streng auf die eigene Organisation begrenzt (kein Cross-Tenant-Zugriff). Realtime-Abonnements wurden präzisiert. Calendly-OAuth nutzt jetzt eine dedizierte oauth_states-Tabelle mit Burn-before-use, der Lovable-Preview-Endpoint vergleicht Bearer-Tokens timing-safe und Google-OAuth verwendet eine fest hinterlegte App-Origin.',
  'Schutz vor Privilege-Escalation, Cross-Tenant-Datenabfluss und OAuth-CSRF/Replay.'
FROM v;
