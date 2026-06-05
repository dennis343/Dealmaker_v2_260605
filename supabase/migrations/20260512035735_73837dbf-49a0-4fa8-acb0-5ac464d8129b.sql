-- v0.477: Lock down SECURITY DEFINER function execute privileges

-- Revoke anon execute on every SECURITY DEFINER function in public
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef = true
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon, public', r.sig);
  END LOOP;
END $$;

-- Internal trigger / maintenance functions: also revoke from authenticated
DO $$
DECLARE
  fn text;
  internal_names text[] := ARRAY[
    'audit_change','handle_new_user','deal_stage_change_cleanup',
    'deals_recalc_score_trg','enforce_org_seat_limit','uvi_enforce_single_default',
    'trg_deal_emit_events','trg_deal_notify','trg_deal_won_enqueue_gconv',
    'trg_deal_won_enqueue_liconv','trg_eskalator_member_grant',
    'trg_org_seed_default_playbook','trg_task_notify',
    'cleanup_expired_recordings','expire_stale_device_pairing_sessions',
    'create_default_recording_policy','grant_eskalator_full_access',
    'enqueue_email','delete_email','read_email_batch','move_to_dlq',
    'verify_api_key','api_rate_limit_check','emit_event','create_notification',
    'refresh_module_status'
  ];
  r record;
BEGIN
  FOREACH fn IN ARRAY internal_names LOOP
    FOR r IN
      SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = fn AND p.prosecdef = true
    LOOP
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', r.sig);
    END LOOP;
  END LOOP;
END $$;

-- Changelog v0.477
DO $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.477', now(), 'DB-Funktionen: EXECUTE-Rechte gehärtet')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id INTO v_id;

  INSERT INTO public.changelog_entries (version_id, category, title, description)
  VALUES
    (v_id, 'security', 'EXECUTE-Rechte für interne Funktionen entzogen',
     'Anonyme Aufrufe sind für alle internen SECURITY DEFINER-Funktionen blockiert; Trigger- und Wartungsfunktionen sind auch für angemeldete Nutzer nicht mehr per RPC erreichbar.');
END $$;
