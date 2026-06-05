
ALTER TABLE public.calendly_events
  ADD COLUMN IF NOT EXISTS questions_and_answers jsonb,
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancel_canceler_type text;
