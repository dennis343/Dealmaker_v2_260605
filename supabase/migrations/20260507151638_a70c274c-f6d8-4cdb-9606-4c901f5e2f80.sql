-- Security hardening
ALTER FUNCTION public.enqueue_email(text, jsonb)        SET search_path = public;
ALTER FUNCTION public.delete_email(text, bigint)        SET search_path = public;
ALTER FUNCTION public.read_email_batch(text, integer, integer) SET search_path = public;
ALTER FUNCTION public.move_to_dlq(text, text, bigint, jsonb)   SET search_path = public;

CREATE SCHEMA IF NOT EXISTS extensions;
GRANT USAGE ON SCHEMA extensions TO postgres, anon, authenticated, service_role;
ALTER EXTENSION pg_trgm SET SCHEMA extensions;

DO $$
DECLARE
  fn text;
  sigs text[] := ARRAY[
    'public.audit_change()',
    'public.create_notification(uuid,uuid,notification_type,text,text,text,text,uuid)',
    'public.trg_task_notify()',
    'public.trg_deal_emit_events()',
    'public.trg_deal_notify()',
    'public.api_rate_limit_check(uuid,integer)',
    'public.emit_event(uuid,text,jsonb)',
    'public.verify_api_key(text)',
    'public.recalculate_lead_score(uuid)',
    'public.handle_new_user()',
    'public.deals_recalc_score_trg()',
    'public.enqueue_email(text,jsonb)',
    'public.delete_email(text,bigint)',
    'public.read_email_batch(text,integer,integer)',
    'public.move_to_dlq(text,text,bigint,jsonb)'
  ];
BEGIN
  FOREACH fn IN ARRAY sigs LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXCEPTION WHEN undefined_function THEN
      RAISE NOTICE 'skip %', fn;
    END;
  END LOOP;
END $$;