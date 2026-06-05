CREATE TABLE IF NOT EXISTS public.user_feature_tours (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  tour_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, tour_key)
);

ALTER TABLE public.user_feature_tours ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own tour rows readable" ON public.user_feature_tours
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own tour rows insertable" ON public.user_feature_tours
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own tour rows updatable" ON public.user_feature_tours
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TRIGGER trg_user_feature_tours_updated_at
BEFORE UPDATE ON public.user_feature_tours
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();