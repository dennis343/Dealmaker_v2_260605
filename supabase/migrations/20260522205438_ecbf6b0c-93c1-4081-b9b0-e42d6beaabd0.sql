-- ============================================================
-- Security hardening: encrypt-at-rest + realtime channel scoping
-- ============================================================

-- 1) telephony_integrations: drop plaintext credential columns,
--    migrate webhook_secret to encrypted column.
ALTER TABLE public.telephony_integrations
  ADD COLUMN IF NOT EXISTS webhook_secret_encrypted text;

-- Backfill: copy existing plaintext secret as-is. decryptSecret() treats
-- values without the "v1:" prefix as legacy plaintext and returns them
-- unchanged, so HMAC verification continues to work until the secret is
-- rotated through the app (which will store a real v1: ciphertext).
UPDATE public.telephony_integrations
   SET webhook_secret_encrypted = webhook_secret
 WHERE webhook_secret_encrypted IS NULL;

ALTER TABLE public.telephony_integrations
  ALTER COLUMN webhook_secret_encrypted SET NOT NULL,
  ALTER COLUMN webhook_secret_encrypted SET DEFAULT encode(extensions.gen_random_bytes(32), 'hex');

ALTER TABLE public.telephony_integrations
  DROP COLUMN IF EXISTS webhook_secret,
  DROP COLUMN IF EXISTS api_token,
  DROP COLUMN IF EXISTS api_username,
  DROP COLUMN IF EXISTS api_password;

-- 2) user_email_integrations: drop plaintext OAuth tokens.
UPDATE public.user_email_integrations
   SET access_token_encrypted = COALESCE(access_token_encrypted, access_token),
       refresh_token_encrypted = COALESCE(refresh_token_encrypted, refresh_token);

ALTER TABLE public.user_email_integrations
  DROP COLUMN IF EXISTS access_token,
  DROP COLUMN IF EXISTS refresh_token;

-- 3) Realtime channel-level authorization for app topic patterns.
--    Replaces the previous policy with one that explicitly enumerates
--    every topic prefix used by the client, each scoped to org/user.
DROP POLICY IF EXISTS authenticated_can_read_own_topic ON realtime.messages;

CREATE POLICY authenticated_can_read_own_topic
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    -- Per-user topics
    realtime.topic() LIKE ('user:' || auth.uid()::text || '%')
    OR realtime.topic() LIKE ('notifications:' || auth.uid()::text || '%')
    OR realtime.topic() LIKE ('notif-' || auth.uid()::text || '%')
    OR realtime.topic() LIKE ('subscriptions:' || auth.uid()::text)
    OR realtime.topic() LIKE ('user-call-sessions:' || auth.uid()::text)

    -- tel-call-<telephony_call_id> : verified via org membership of that call
    OR (
      realtime.topic() LIKE 'tel-call-%'
      AND EXISTS (
        SELECT 1 FROM public.telephony_calls tc
        WHERE tc.id::text = substring(realtime.topic() FROM 10)
          AND public.is_org_member(tc.organization_id)
      )
    )

    -- call:<call_session_id> live-coaching channel
    OR (
      realtime.topic() LIKE 'call:%'
      AND EXISTS (
        SELECT 1 FROM public.call_sessions cs
        WHERE cs.id::text = substring(realtime.topic() FROM 6)
          AND (cs.user_id = auth.uid() OR public.is_org_member(cs.organization_id))
      )
    )

    -- Org-scoped topics with shape "<prefix>-<organization_id>"
    OR (
      (
        realtime.topic() LIKE 'power-dialer-%'
        OR realtime.topic() LIKE 'inbound-calls-%'
        OR realtime.topic() LIKE 'admin-users-live-%'
      )
      AND EXISTS (
        SELECT 1
        WHERE public.is_org_member(
          NULLIF(regexp_replace(realtime.topic(), '^[a-z-]+-', ''), '')::uuid
        )
      )
    )
  );
