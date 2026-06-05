-- Security fix 1: prevent self-privilege-escalation on organization_members.
-- Users with manage_users could previously UPDATE their own row and set role_id
-- to Super Admin. Split members_manage so self-rows are excluded.
DROP POLICY IF EXISTS members_manage ON public.organization_members;

CREATE POLICY members_manage_others_select
  ON public.organization_members
  FOR SELECT
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id));

CREATE POLICY members_manage_others_insert
  ON public.organization_members
  FOR INSERT
  WITH CHECK (
    is_org_member(organization_id)
    AND has_permission('manage_users', organization_id)
    AND (user_id IS NULL OR user_id <> auth.uid())
  );

CREATE POLICY members_manage_others_update
  ON public.organization_members
  FOR UPDATE
  USING (
    is_org_member(organization_id)
    AND has_permission('manage_users', organization_id)
    AND (user_id IS NULL OR user_id <> auth.uid())
  )
  WITH CHECK (
    is_org_member(organization_id)
    AND has_permission('manage_users', organization_id)
    AND (user_id IS NULL OR user_id <> auth.uid())
  );

CREATE POLICY members_manage_others_delete
  ON public.organization_members
  FOR DELETE
  USING (
    is_org_member(organization_id)
    AND has_permission('manage_users', organization_id)
    AND (user_id IS NULL OR user_id <> auth.uid())
  );

-- Security fix 2: realtime.messages — is_team_lead_for(_user_id, _org_id) was
-- called with swapped arguments, so team leads were silently denied access.
DROP POLICY IF EXISTS authenticated_can_read_own_topic ON realtime.messages;

CREATE POLICY authenticated_can_read_own_topic
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    (realtime.topic() LIKE ('user:' || (auth.uid())::text || '%'))
    OR (realtime.topic() LIKE ('notifications:' || (auth.uid())::text || '%'))
    OR (realtime.topic() LIKE ('notif-' || (auth.uid())::text || '%'))
    OR (realtime.topic() = ('subscriptions:' || (auth.uid())::text))
    OR (realtime.topic() = ('user-call-sessions:' || (auth.uid())::text))
    OR (
      realtime.topic() LIKE 'tel-call-%'
      AND EXISTS (
        SELECT 1 FROM public.telephony_calls tc
        WHERE (tc.id)::text = substring(realtime.topic() FROM 10)
          AND public.is_org_member(tc.organization_id)
          AND (
            tc.user_id = auth.uid()
            OR public.is_team_lead_for(tc.user_id, tc.organization_id)
            OR public.has_permission('view_all_calls', tc.organization_id)
          )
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
      (
        realtime.topic() LIKE 'power-dialer-%'
        OR realtime.topic() LIKE 'inbound-calls-%'
        OR realtime.topic() LIKE 'admin-users-live-%'
      )
      AND EXISTS (
        SELECT 1
        WHERE public.is_org_member(
          (NULLIF(regexp_replace(realtime.topic(), '^[a-z-]+-', ''), ''))::uuid
        )
      )
    )
  );
