-- v0.478: extend realtime.messages allowlist with org-scoped tel-call topic

DROP POLICY IF EXISTS authenticated_can_read_own_topic ON realtime.messages;

CREATE POLICY authenticated_can_read_own_topic ON realtime.messages
FOR SELECT TO authenticated
USING (
  realtime.topic() LIKE ('user:' || auth.uid()::text || '%')
  OR realtime.topic() LIKE ('notifications:' || auth.uid()::text || '%')
  OR realtime.topic() LIKE ('notif-' || auth.uid()::text || '%')
  OR (
    realtime.topic() LIKE 'tel-call-%'
    AND EXISTS (
      SELECT 1 FROM public.telephony_calls tc
      WHERE tc.id::text = substring(realtime.topic() FROM 10)
        AND public.is_org_member(tc.organization_id)
    )
  )
);

DO $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.478', now(), 'Realtime: Org-Scoping für Telefonie-Kanäle')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;

  INSERT INTO public.changelog_entries (version_id, category, title, description)
  VALUES
    (v_id, 'security', 'Realtime-Telefonie-Kanal org-skopiert',
     'tel-call-Kanäle sind nur abonnierbar, wenn der Anruf zur eigenen Organisation gehört.');
END $$;
