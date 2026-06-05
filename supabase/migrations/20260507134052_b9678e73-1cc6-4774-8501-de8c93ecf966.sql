
DO $$
DECLARE _uid uuid;
BEGIN
  SELECT id INTO _uid FROM auth.users WHERE lower(email) = 'dennis@eskalator.ag' LIMIT 1;
  IF _uid IS NULL THEN
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data, is_super_admin,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      gen_random_uuid(),
      'authenticated', 'authenticated',
      'dennis@eskalator.ag',
      crypt('Verbr@cken-Init-2026!a8K3', gen_salt('bf')),
      now(), now(), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Dennis (Super Admin)"}'::jsonb,
      false, '', '', '', ''
    );
  ELSE
    -- Reset password for existing user
    UPDATE auth.users
      SET encrypted_password = crypt('Verbr@cken-Init-2026!a8K3', gen_salt('bf')),
          email_confirmed_at = COALESCE(email_confirmed_at, now()),
          updated_at = now()
      WHERE id = _uid;
  END IF;
END $$;
