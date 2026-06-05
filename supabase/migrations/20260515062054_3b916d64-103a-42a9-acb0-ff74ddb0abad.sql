
-- Seed AI mode settings for existing organizations
INSERT INTO public.settings (organization_id, key, value)
SELECT o.id, k.key, k.value
FROM public.organizations o
CROSS JOIN (VALUES
  ('ai_mode_live_coach', '"balanced"'::jsonb),
  ('ai_mode_post_call_coach', '"balanced"'::jsonb),
  ('ai_mode_transcription', '"balanced"'::jsonb),
  ('ai_mode_summarize', '"balanced"'::jsonb),
  ('ai_mode_screen_analysis', '"balanced"'::jsonb),
  ('ai_mode_script_coach', '"balanced"'::jsonb),
  ('ai_mode_contact_parsing', '"balanced"'::jsonb),
  ('ai_monthly_budget_usd', '0'::jsonb)
) AS k(key, value)
ON CONFLICT (organization_id, key) DO NOTHING;

-- Trigger: seed defaults for new organizations
CREATE OR REPLACE FUNCTION public.seed_ai_settings_for_new_org()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.settings (organization_id, key, value) VALUES
    (NEW.id, 'ai_mode_live_coach', '"balanced"'::jsonb),
    (NEW.id, 'ai_mode_post_call_coach', '"balanced"'::jsonb),
    (NEW.id, 'ai_mode_transcription', '"balanced"'::jsonb),
    (NEW.id, 'ai_mode_summarize', '"balanced"'::jsonb),
    (NEW.id, 'ai_mode_screen_analysis', '"balanced"'::jsonb),
    (NEW.id, 'ai_mode_script_coach', '"balanced"'::jsonb),
    (NEW.id, 'ai_mode_contact_parsing', '"balanced"'::jsonb),
    (NEW.id, 'ai_monthly_budget_usd', '0'::jsonb)
  ON CONFLICT (organization_id, key) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_seed_ai_settings ON public.organizations;
CREATE TRIGGER trg_seed_ai_settings
AFTER INSERT ON public.organizations
FOR EACH ROW
EXECUTE FUNCTION public.seed_ai_settings_for_new_org();
