ALTER TABLE public.user_video_integrations
  ADD COLUMN IF NOT EXISTS last_notified_expiry_at timestamptz;