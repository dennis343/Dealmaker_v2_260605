-- Split Call-Coach addon into Live Call Coach (2A) and Offline Coaching (2B)
ALTER TYPE public.addon_key ADD VALUE IF NOT EXISTS 'live_call_coach';
ALTER TYPE public.addon_key ADD VALUE IF NOT EXISTS 'offline_coaching';