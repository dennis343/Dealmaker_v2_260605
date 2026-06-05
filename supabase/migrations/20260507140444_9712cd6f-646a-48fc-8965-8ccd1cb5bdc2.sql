SELECT cron.schedule(
  'dispatch-webhooks-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://project--645eaa3d-2130-4c19-a15f-f150f6731a0d.lovable.app/api/public/webhook-dispatch',
    headers := '{"Content-Type":"application/json","apikey":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp3ZHpjenJzcHlzd3ZiY29xY2FtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgxNTQ1MDcsImV4cCI6MjA5MzczMDUwN30.vYL-NKGE-zsm5iVK_j4l_lzgCJR7VwtHm1eKNCBaatw"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);