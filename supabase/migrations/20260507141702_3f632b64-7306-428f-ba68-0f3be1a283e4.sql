ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS email_dispatched_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_skip boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_notifications_email_pending
  ON public.notifications (created_at)
  WHERE email_dispatched_at IS NULL AND email_skip = false;

-- Schedule notification-email dispatcher every minute
DO $$
DECLARE
  _job_id bigint;
  _url text := 'https://project--645eaa3d-2130-4c19-a15f-f150f6731a0d.lovable.app/api/public/notification-emails';
  _anon text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp3ZHpjenJzcHlzd3ZiY29xY2FtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgxNTQ1MDcsImV4cCI6MjA5MzczMDUwN30.vYL-NKGE-zsm5iVK_j4l_lzgCJR7VwtHm1eKNCBaatw';
BEGIN
  SELECT jobid INTO _job_id FROM cron.job WHERE jobname = 'dispatch-notification-emails';
  IF _job_id IS NOT NULL THEN
    PERFORM cron.unschedule(_job_id);
  END IF;
  PERFORM cron.schedule(
    'dispatch-notification-emails',
    '* * * * *',
    format($cron$
      SELECT net.http_post(
        url := %L,
        headers := jsonb_build_object('Content-Type','application/json','apikey',%L,'Authorization','Bearer '||%L),
        body := '{}'::jsonb
      );
    $cron$, _url, _anon, _anon)
  );
END $$;