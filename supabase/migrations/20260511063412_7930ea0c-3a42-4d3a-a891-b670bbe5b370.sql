-- Helper to revoke EXECUTE from anon/authenticated/PUBLIC for non-RPC SECURITY DEFINER functions.
-- These are either trigger functions (called only by Postgres) or internal helpers
-- (called only by SECURITY DEFINER wrappers / cron / webhooks via service-role).

DO $$
DECLARE
  fname text;
  internal_funcs text[] := ARRAY[
    -- Trigger functions
    'audit_change()',
    'contacts_normalize_phone()',
    'set_updated_at()',
    'update_updated_at_column()',
    'touch_updated_at_cf()',
    'enforce_device_limit()',
    'enforce_org_seat_limit()',
    'create_default_recording_policy()',
    'handle_new_user()',
    'trg_task_notify()',
    'trg_deal_emit_events()',
    'trg_deal_notify()',
    'deals_recalc_score_trg()',
    -- Internal helpers (used only via cron, service role, or other SECURITY DEFINER wrappers)
    'cleanup_expired_recordings()',
    'emit_event(uuid, text, jsonb)',
    'enqueue_email(text, jsonb)',
    'delete_email(text, bigint)',
    'move_to_dlq(text, text, bigint, jsonb)',
    'read_email_batch(text, integer, integer)',
    'api_rate_limit_check(uuid, integer)',
    'recalculate_lead_score(uuid)',
    'evaluate_scoring_rule(public.scoring_rules, public.deals, public.contacts)',
    'verify_api_key(text)',
    'expire_stale_device_pairing_sessions()',
    'create_notification(uuid, uuid, public.notification_type, text, text, text, text, uuid)',
    'expire_scale_trial_if_due(uuid)',
    'refresh_module_status(uuid)'
  ];
BEGIN
  FOREACH fname IN ARRAY internal_funcs LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', fname);
    EXCEPTION WHEN undefined_function THEN
      RAISE NOTICE 'skipping missing function: %', fname;
    END;
  END LOOP;
END $$;