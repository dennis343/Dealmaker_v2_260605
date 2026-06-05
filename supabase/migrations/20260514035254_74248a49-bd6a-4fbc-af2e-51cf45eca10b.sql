ALTER TABLE public.live_call_intelligence_snapshots
  ADD COLUMN IF NOT EXISTS uncertainty_detected boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS uncertainty_phrase text,
  ADD COLUMN IF NOT EXISTS uncertainty_confidence numeric(4,2),
  ADD COLUMN IF NOT EXISTS conversation_stalled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stall_duration_sec integer,
  ADD COLUMN IF NOT EXISTS personality_signals jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS proactive_hint text;

ALTER TABLE public.call_sessions
  ADD COLUMN IF NOT EXISTS personality_profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS uncertainty_events jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS stall_events jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS auto_tasks_generated boolean NOT NULL DEFAULT false;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS call_session_id uuid REFERENCES public.call_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS auto_generated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_reason text;

CREATE INDEX IF NOT EXISTS idx_tasks_call_session ON public.tasks(call_session_id) WHERE call_session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_auto_generated ON public.tasks(auto_generated) WHERE auto_generated = true;