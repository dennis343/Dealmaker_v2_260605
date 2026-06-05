CREATE TABLE IF NOT EXISTS public.device_pairing_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  created_by uuid NOT NULL,
  target_user_id uuid NOT NULL,
  device_label text,
  pairing_token_hash text NOT NULL UNIQUE,
  manual_code_hash text UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'expired', 'cancelled', 'failed')),
  expires_at timestamptz NOT NULL,
  completed_at timestamptz,
  completed_device_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_pairing_sessions_target ON public.device_pairing_sessions(target_user_id, status, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_pairing_sessions_created_by ON public.device_pairing_sessions(created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_pairing_sessions_expires ON public.device_pairing_sessions(expires_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.paired_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  device_name text,
  device_label text,
  platform text,
  device_identifier text,
  push_token text,
  notification_permission_status text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'revoked')),
  last_seen_at timestamptz,
  paired_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_paired_devices_user ON public.paired_devices(user_id, status);
CREATE INDEX IF NOT EXISTS idx_paired_devices_org ON public.paired_devices(organization_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_paired_devices_unique_identifier ON public.paired_devices(user_id, device_identifier) WHERE device_identifier IS NOT NULL AND status <> 'revoked';

CREATE TABLE IF NOT EXISTS public.call_device_commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  device_id uuid REFERENCES public.paired_devices(id) ON DELETE SET NULL,
  target_phone text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'accepted', 'failed', 'cancelled')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_call_device_commands_user_status ON public.call_device_commands(user_id, status, created_at DESC);

ALTER TABLE public.device_pairing_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paired_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_device_commands ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dps_creator_select ON public.device_pairing_sessions;
DROP POLICY IF EXISTS dps_creator_insert ON public.device_pairing_sessions;
DROP POLICY IF EXISTS dps_creator_update ON public.device_pairing_sessions;
DROP POLICY IF EXISTS dps_admin_all ON public.device_pairing_sessions;
DROP POLICY IF EXISTS pd_self_select ON public.paired_devices;
DROP POLICY IF EXISTS pd_self_update ON public.paired_devices;
DROP POLICY IF EXISTS pd_admin_all ON public.paired_devices;
DROP POLICY IF EXISTS cdc_self_select ON public.call_device_commands;
DROP POLICY IF EXISTS cdc_self_update ON public.call_device_commands;
DROP POLICY IF EXISTS cdc_admin_all ON public.call_device_commands;

CREATE POLICY dps_creator_select ON public.device_pairing_sessions FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR target_user_id = auth.uid());
CREATE POLICY dps_creator_insert ON public.device_pairing_sessions FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND target_user_id = auth.uid() AND public.is_org_member(organization_id));
CREATE POLICY dps_creator_update ON public.device_pairing_sessions FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR target_user_id = auth.uid())
  WITH CHECK (created_by = auth.uid() OR target_user_id = auth.uid());
CREATE POLICY dps_admin_all ON public.device_pairing_sessions FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id));

CREATE POLICY pd_self_select ON public.paired_devices FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY pd_self_update ON public.paired_devices FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
CREATE POLICY pd_admin_all ON public.paired_devices FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id));

CREATE POLICY cdc_self_select ON public.call_device_commands FOR SELECT TO authenticated
  USING (user_id = auth.uid());
CREATE POLICY cdc_self_update ON public.call_device_commands FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
CREATE POLICY cdc_admin_all ON public.call_device_commands FOR ALL TO authenticated
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_users', organization_id));

DROP TRIGGER IF EXISTS trg_device_pairing_sessions_updated_at ON public.device_pairing_sessions;
CREATE TRIGGER trg_device_pairing_sessions_updated_at
  BEFORE UPDATE ON public.device_pairing_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_paired_devices_updated_at ON public.paired_devices;
CREATE TRIGGER trg_paired_devices_updated_at
  BEFORE UPDATE ON public.paired_devices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_call_device_commands_updated_at ON public.call_device_commands;
CREATE TRIGGER trg_call_device_commands_updated_at
  BEFORE UPDATE ON public.call_device_commands
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.expire_stale_device_pairing_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _count integer;
BEGIN
  UPDATE public.device_pairing_sessions
     SET status = 'expired', updated_at = now()
   WHERE status = 'pending'
     AND expires_at < now();
  GET DIAGNOSTICS _count = ROW_COUNT;
  RETURN _count;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_device_pairing_session(_target_user_id uuid DEFAULT NULL::uuid, _device_label text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  _actor_id uuid := auth.uid();
  _target_id uuid := coalesce(_target_user_id, auth.uid());
  _org_id uuid;
  _perms jsonb := '[]'::jsonb;
  _active_count int;
  _token text;
  _manual_code text;
  _expires_at timestamptz := now() + interval '10 minutes';
  _session_id uuid;
BEGIN
  IF _actor_id IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  PERFORM public.expire_stale_device_pairing_sessions();

  SELECT m.organization_id, coalesce(r.permissions, '[]'::jsonb)
    INTO _org_id, _perms
  FROM public.organization_members m
  LEFT JOIN public.roles r ON r.id = m.role_id
  WHERE m.user_id = _actor_id AND m.status = 'active'
  ORDER BY m.created_at ASC LIMIT 1;

  IF _org_id IS NULL THEN RAISE EXCEPTION 'no_active_organization'; END IF;

  IF _target_id <> _actor_id THEN
    IF NOT (_perms ? 'all' OR _perms ? 'manage_users') THEN RAISE EXCEPTION 'forbidden'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.organization_members tm
      WHERE tm.user_id = _target_id AND tm.organization_id = _org_id AND tm.status = 'active'
    ) THEN RAISE EXCEPTION 'target_not_in_organization'; END IF;
  END IF;

  SELECT count(*) INTO _active_count
  FROM public.paired_devices
  WHERE user_id = _target_id AND status = 'active';
  IF _active_count >= 3 THEN RAISE EXCEPTION 'device_limit_reached'; END IF;

  _token := 'pair_' || rtrim(replace(replace(encode(extensions.gen_random_bytes(32), 'base64'), '+', '-'), '/', '_'), '=');
  _manual_code := lpad((floor(random() * 1000000))::int::text, 6, '0');

  INSERT INTO public.device_pairing_sessions (
    organization_id, created_by, target_user_id, device_label,
    pairing_token_hash, manual_code_hash, expires_at
  ) VALUES (
    _org_id, _actor_id, _target_id, nullif(left(coalesce(_device_label, ''), 100), ''),
    encode(extensions.digest(_token, 'sha256'), 'hex'),
    encode(extensions.digest(_manual_code, 'sha256'), 'hex'),
    _expires_at
  ) RETURNING id INTO _session_id;

  RETURN jsonb_build_object(
    'success', true,
    'pairing_session_id', _session_id,
    'pairing_token', _token,
    'manual_code', _manual_code,
    'expires_at', to_char(_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'ttl_seconds', 600
  );
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'token_collision_retry';
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_device_pairing(_pairing_token text, _device_name text DEFAULT NULL::text, _platform text DEFAULT NULL::text, _device_identifier text DEFAULT NULL::text, _push_token text DEFAULT NULL::text, _notification_permission_status text DEFAULT NULL::text, _user_agent text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
DECLARE
  _session record;
  _device_id uuid;
  _name text;
BEGIN
  IF nullif(_pairing_token, '') IS NULL THEN RAISE EXCEPTION 'missing_pairing_token'; END IF;
  PERFORM public.expire_stale_device_pairing_sessions();

  SELECT * INTO _session
  FROM public.device_pairing_sessions
  WHERE pairing_token_hash = encode(extensions.digest(_pairing_token, 'sha256'), 'hex')
  LIMIT 1;

  IF _session.id IS NULL THEN RAISE EXCEPTION 'invalid_pairing_token'; END IF;
  IF _session.status = 'completed' THEN RAISE EXCEPTION 'pairing_already_completed'; END IF;
  IF _session.status <> 'pending' THEN RAISE EXCEPTION 'pairing_not_pending'; END IF;
  IF _session.expires_at < now() THEN
    UPDATE public.device_pairing_sessions SET status = 'expired' WHERE id = _session.id;
    RAISE EXCEPTION 'pairing_expired';
  END IF;

  _name := coalesce(nullif(left(coalesce(_device_name, ''), 100), ''), nullif(_session.device_label, ''), 'Neues Gerät');

  IF nullif(_device_identifier, '') IS NOT NULL THEN
    UPDATE public.paired_devices
       SET status = 'revoked', updated_at = now()
     WHERE user_id = _session.target_user_id
       AND device_identifier = _device_identifier
       AND status <> 'revoked';
  END IF;

  INSERT INTO public.paired_devices (
    organization_id, user_id, device_name, device_label, platform, device_identifier,
    push_token, notification_permission_status, status, last_seen_at
  ) VALUES (
    _session.organization_id,
    _session.target_user_id,
    _name,
    nullif(_session.device_label, ''),
    nullif(left(coalesce(_platform, ''), 40), ''),
    nullif(left(coalesce(_device_identifier, ''), 200), ''),
    nullif(left(coalesce(_push_token, ''), 500), ''),
    nullif(left(coalesce(_notification_permission_status, ''), 40), ''),
    'active',
    now()
  ) RETURNING id INTO _device_id;

  UPDATE public.device_pairing_sessions
     SET status = 'completed', completed_at = now(), completed_device_id = _device_id
   WHERE id = _session.id AND status = 'pending';

  RETURN jsonb_build_object('success', true, 'device_id', _device_id, 'status', 'active');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_device_pairing_session_status(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _actor_id uuid := auth.uid();
  _session record;
BEGIN
  IF _actor_id IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  PERFORM public.expire_stale_device_pairing_sessions();
  SELECT id, status, expires_at, completed_at, completed_device_id, created_by, target_user_id, organization_id
    INTO _session
  FROM public.device_pairing_sessions
  WHERE id = _session_id;
  IF _session.id IS NULL THEN RAISE EXCEPTION 'pairing_session_not_found'; END IF;
  IF NOT (_session.created_by = _actor_id OR _session.target_user_id = _actor_id OR (public.is_org_member(_session.organization_id) AND public.has_permission('manage_users', _session.organization_id))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'status', _session.status,
    'expires_at', _session.expires_at,
    'completed_at', _session.completed_at,
    'completed_device_id', _session.completed_device_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_paired_device(_device_id uuid, _action text DEFAULT 'deactivate')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _actor_id uuid := auth.uid();
  _device record;
  _next_status text;
BEGIN
  IF _actor_id IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  SELECT * INTO _device FROM public.paired_devices WHERE id = _device_id;
  IF _device.id IS NULL THEN RAISE EXCEPTION 'device_not_found'; END IF;
  IF NOT (_device.user_id = _actor_id OR (public.is_org_member(_device.organization_id) AND public.has_permission('manage_users', _device.organization_id))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  _next_status := CASE WHEN _action = 'remove' THEN 'revoked' WHEN _action = 'activate' THEN 'active' ELSE 'inactive' END;
  UPDATE public.paired_devices
     SET status = _next_status,
         last_seen_at = CASE WHEN _next_status = 'active' THEN coalesce(last_seen_at, now()) ELSE last_seen_at END
   WHERE id = _device_id;
  RETURN jsonb_build_object('success', true, 'device_id', _device_id, 'status', _next_status);
END;
$$;

REVOKE ALL ON FUNCTION public.expire_stale_device_pairing_sessions() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_device_pairing_session(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_device_pairing(text, text, text, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_device_pairing_session_status(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_paired_device(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_device_pairing_session(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_device_pairing(text, text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_device_pairing_session_status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_paired_device(uuid, text) TO authenticated;

WITH v AS (
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.368', 'Geräte-Kopplung neu aufgesetzt: stabile Pairing-Sessions, QR-/Manual-Code, Mobile-Pairing und Gerätestatus.', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary, released_at = EXCLUDED.released_at
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'fix', 'Geräte-Kopplung stabil neu aufgebaut', 'Die defekte QR-Code-Erzeugung wurde durch ein neues Pairing-Modell mit sicheren, ablaufenden Sessions, manuellem Code, Mobile-Pairing-Zielseite und sauberem Gerätestatus ersetzt. Die Datenstruktur ist für spätere Push- und Telefonie-Commands vorbereitet.', 1
FROM v
ON CONFLICT DO NOTHING;