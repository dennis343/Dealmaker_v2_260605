CREATE OR REPLACE FUNCTION public.create_device_pairing_token(
  _target_user_id uuid DEFAULT NULL,
  _device_name_hint text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_id uuid := auth.uid();
  _target_id uuid := coalesce(_target_user_id, auth.uid());
  _org_id uuid;
  _actor_perms text[] := ARRAY[]::text[];
  _active_count int;
  _raw text;
  _token text;
  _expires_at timestamptz := now() + interval '15 minutes';
BEGIN
  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  SELECT m.organization_id, coalesce(r.permissions, ARRAY[]::text[])
    INTO _org_id, _actor_perms
  FROM public.organization_members m
  LEFT JOIN public.roles r ON r.id = m.role_id
  WHERE m.user_id = _actor_id
    AND m.status = 'active'
  ORDER BY m.created_at ASC
  LIMIT 1;

  IF _org_id IS NULL THEN
    RAISE EXCEPTION 'no_active_organization';
  END IF;

  IF _target_id <> _actor_id THEN
    IF NOT ('all' = ANY(_actor_perms) OR 'manage_users' = ANY(_actor_perms)) THEN
      RAISE EXCEPTION 'forbidden';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.organization_members tm
      WHERE tm.user_id = _target_id
        AND tm.organization_id = _org_id
        AND tm.status = 'active'
    ) THEN
      RAISE EXCEPTION 'target_not_in_organization';
    END IF;
  END IF;

  SELECT count(*) INTO _active_count
  FROM public.user_devices
  WHERE user_id = _target_id
    AND is_active = true;

  IF _active_count >= 3 THEN
    RAISE EXCEPTION 'device_limit_reached';
  END IF;

  _raw := replace(replace(encode(gen_random_bytes(24), 'base64'), '+', '-'), '/', '_');
  _raw := rtrim(_raw, '=');
  _token := 'dvc_' || _raw;

  INSERT INTO public.device_pairing_tokens (
    user_id,
    organization_id,
    token_hash,
    device_name_hint,
    expires_at
  ) VALUES (
    _target_id,
    _org_id,
    encode(digest(_token, 'sha256'), 'hex'),
    nullif(left(coalesce(_device_name_hint, ''), 80), ''),
    _expires_at
  );

  RETURN jsonb_build_object(
    'token', _token,
    'expiresAt', to_char(_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'ttlMinutes', 15
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_device_pairing_token(
  _token text,
  _device_name text,
  _platform text DEFAULT NULL,
  _user_agent text DEFAULT NULL,
  _phone_number text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_id uuid := auth.uid();
  _tok record;
  _device_id uuid;
BEGIN
  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  SELECT id, user_id, organization_id, expires_at, consumed_at
    INTO _tok
  FROM public.device_pairing_tokens
  WHERE token_hash = encode(digest(_token, 'sha256'), 'hex')
  LIMIT 1;

  IF _tok.id IS NULL THEN
    RAISE EXCEPTION 'invalid_code';
  END IF;

  IF _tok.consumed_at IS NOT NULL THEN
    RAISE EXCEPTION 'code_already_used';
  END IF;

  IF _tok.expires_at < now() THEN
    RAISE EXCEPTION 'code_expired';
  END IF;

  IF _tok.user_id <> _actor_id THEN
    RAISE EXCEPTION 'wrong_account';
  END IF;

  INSERT INTO public.user_devices (
    user_id,
    organization_id,
    device_name,
    platform,
    user_agent,
    phone_number,
    last_seen_at
  ) VALUES (
    _tok.user_id,
    _tok.organization_id,
    coalesce(left(nullif(_device_name, ''), 80), 'Neues Gerät'),
    nullif(left(coalesce(_platform, ''), 40), ''),
    nullif(left(coalesce(_user_agent, ''), 400), ''),
    nullif(left(coalesce(_phone_number, ''), 40), ''),
    now()
  )
  RETURNING id INTO _device_id;

  UPDATE public.device_pairing_tokens
  SET consumed_at = now(), consumed_device_id = _device_id
  WHERE id = _tok.id;

  RETURN jsonb_build_object('ok', true, 'deviceId', _device_id);
END;
$$;

REVOKE ALL ON FUNCTION public.create_device_pairing_token(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.redeem_device_pairing_token(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_device_pairing_token(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_device_pairing_token(text, text, text, text, text) TO authenticated;

WITH v AS (
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.355', 'Geräte-Kopplung stabilisiert: QR-Code-Erzeugung und Einlösung laufen über abgesicherte Backend-Aktionen.', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary, released_at = EXCLUDED.released_at
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'fix', 'Geräteanbindung repariert', 'Die Geräte-Kopplung erzeugt QR-Codes jetzt über eine robuste, abgesicherte Backend-Aktion und löst Codes mit klaren Fehlerzuständen ein. Damit funktionieren QR-Code-Erstellung, Login-Weiterleitung und Geräte-Speicherung zuverlässiger.', 1
FROM v
ON CONFLICT DO NOTHING;