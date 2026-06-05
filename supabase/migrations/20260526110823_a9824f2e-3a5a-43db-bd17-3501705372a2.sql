-- Finding 1: drop unused single-arg has_permission overload (eliminates the
-- cross-tenant footgun even though no policy currently references it).
DROP FUNCTION IF EXISTS public.has_permission(text);

-- Finding 3: tighten realtime.messages policy so subscribing to a
-- tel-call-<id> topic requires the caller to also be the call's owner,
-- their team lead, or to have view_all_calls in the call's org.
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
            OR public.is_team_lead_for(tc.organization_id, tc.user_id)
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
            OR public.is_team_lead_for(cs.organization_id, cs.user_id)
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