SELECT cron.alter_job(
  (SELECT jobid FROM cron.job WHERE jobname = 'dispatch-notification-emails' LIMIT 1),
  command := $$
      SELECT net.http_post(
        url := 'https://project--645eaa3d-2130-4c19-a15f-f150f6731a0d.lovable.app/api/public/notification-emails',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (
            SELECT decrypted_secret FROM vault.decrypted_secrets
            WHERE name = 'email_queue_service_role_key'
          )
        ),
        body := '{}'::jsonb
      );
    $$
);
