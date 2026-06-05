-- 1. Tighten realtime.messages policy for call:<session_id> topics
DROP POLICY IF EXISTS "authenticated_can_read_own_topic" ON realtime.messages;

CREATE POLICY "authenticated_can_read_own_topic"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  (realtime.topic() LIKE ('user:' || (auth.uid())::text || '%'))
  OR (realtime.topic() LIKE ('notifications:' || (auth.uid())::text || '%'))
  OR (realtime.topic() LIKE ('notif-' || (auth.uid())::text || '%'))
  OR (realtime.topic() LIKE ('subscriptions:' || (auth.uid())::text))
  OR (realtime.topic() LIKE ('user-call-sessions:' || (auth.uid())::text))
  OR (
    realtime.topic() LIKE 'tel-call-%'
    AND EXISTS (
      SELECT 1 FROM public.telephony_calls tc
      WHERE (tc.id)::text = substring(realtime.topic() FROM 10)
        AND public.is_org_member(tc.organization_id)
    )
  )
  OR (
    realtime.topic() LIKE 'call:%'
    AND EXISTS (
      SELECT 1 FROM public.call_sessions cs
      WHERE (cs.id)::text = substring(realtime.topic() FROM 6)
        AND (
          cs.user_id = auth.uid()
          OR public.is_team_lead_for(cs.user_id, cs.organization_id)
          OR public.has_permission('view_all_calls', cs.organization_id)
        )
    )
  )
  OR (
    (realtime.topic() LIKE 'power-dialer-%'
      OR realtime.topic() LIKE 'inbound-calls-%'
      OR realtime.topic() LIKE 'admin-users-live-%')
    AND EXISTS (
      SELECT 1 WHERE public.is_org_member(
        (NULLIF(regexp_replace(realtime.topic(), '^[a-z-]+-', ''), ''))::uuid
      )
    )
  )
);

-- 2. webauthn_challenges: explicit deny-all for end users (server uses service role)
CREATE POLICY "webauthn_challenges_no_client_access"
ON public.webauthn_challenges
FOR ALL
TO authenticated, anon
USING (false)
WITH CHECK (false);

-- 3. Version + changelog
DO $$
DECLARE _v uuid;
BEGIN
  INSERT INTO public.app_versions(version, released_at, summary)
  VALUES ('0.651', now(), 'Security hardening: live call channel access + webauthn_challenges lockdown')
  ON CONFLICT (version) DO NOTHING
  RETURNING id INTO _v;
  IF _v IS NULL THEN
    SELECT id INTO _v FROM public.app_versions WHERE version = '0.651';
  END IF;
  INSERT INTO public.changelog_entries(version_id, category, title, description)
  VALUES
    (_v, 'security', 'Live-Coaching-Channel abgesichert',
     'Realtime-Topic call:<id> nur noch für Owner, Team-Lead oder view_all_calls.'),
    (_v, 'security', 'WebAuthn-Challenges abgeschottet',
     'Client-Zugriff explizit verboten; nur Server-Code (Service Role) liest/schreibt.');
END $$;