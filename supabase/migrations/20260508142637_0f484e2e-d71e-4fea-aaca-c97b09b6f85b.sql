ALTER TABLE public.pipeline_stages
  ADD COLUMN IF NOT EXISTS win_probability numeric(5,2) NOT NULL DEFAULT 0
    CHECK (win_probability >= 0 AND win_probability <= 100);

UPDATE public.pipeline_stages SET win_probability = 100 WHERE is_won_stage = true AND win_probability = 0;
UPDATE public.pipeline_stages SET win_probability = 0 WHERE is_lost_stage = true;