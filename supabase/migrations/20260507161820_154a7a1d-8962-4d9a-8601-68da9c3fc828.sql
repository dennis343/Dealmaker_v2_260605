
-- ============= Call Transcripts =============
CREATE TABLE public.call_transcripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  recording_id uuid NOT NULL REFERENCES public.call_recordings(id) ON DELETE CASCADE,
  language text,
  full_text text,
  segments jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{speaker, start_ms, end_ms, text}]
  speaker_stats jsonb,                           -- {agent_talk_s, customer_talk_s, talk_ratio, listen_ratio, longest_monologue_s, num_pauses}
  model_used text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recording_id)
);
CREATE INDEX idx_ct_org ON public.call_transcripts(organization_id);
ALTER TABLE public.call_transcripts ENABLE ROW LEVEL SECURITY;

CREATE POLICY ct_select ON public.call_transcripts FOR SELECT
  USING (
    is_org_member(organization_id) AND EXISTS (
      SELECT 1 FROM public.call_recordings cr
      WHERE cr.id = call_transcripts.recording_id
        AND (
          cr.user_id = auth.uid()
          OR has_permission('view_all_calls', cr.organization_id)
          OR is_team_lead_for(cr.user_id, cr.organization_id)
        )
    )
  );

CREATE TRIGGER trg_ct_updated BEFORE UPDATE ON public.call_transcripts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============= Call Analyses =============
CREATE TABLE public.call_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  recording_id uuid NOT NULL REFERENCES public.call_recordings(id) ON DELETE CASCADE,
  summary text,
  key_points jsonb DEFAULT '[]'::jsonb,
  next_actions jsonb DEFAULT '[]'::jsonb,
  tags jsonb DEFAULT '[]'::jsonb,
  crm_suggestions jsonb DEFAULT '{}'::jsonb,
  sentiment text,
  model_used text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recording_id)
);
CREATE INDEX idx_ca_org ON public.call_analyses(organization_id);
ALTER TABLE public.call_analyses ENABLE ROW LEVEL SECURITY;

CREATE POLICY ca_select ON public.call_analyses FOR SELECT
  USING (
    is_org_member(organization_id) AND EXISTS (
      SELECT 1 FROM public.call_recordings cr
      WHERE cr.id = call_analyses.recording_id
        AND (
          cr.user_id = auth.uid()
          OR has_permission('view_all_calls', cr.organization_id)
          OR is_team_lead_for(cr.user_id, cr.organization_id)
        )
    )
  );

CREATE TRIGGER trg_ca_updated BEFORE UPDATE ON public.call_analyses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============= Cleanup function (audio + transcripts) =============
CREATE OR REPLACE FUNCTION public.cleanup_expired_recordings()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _r record;
BEGIN
  -- Audio expiry: remove storage object & blank storage_path, mark expired
  FOR _r IN
    SELECT id, storage_path
    FROM public.call_recordings
    WHERE storage_path IS NOT NULL
      AND audio_expires_at < now()
  LOOP
    DELETE FROM storage.objects
      WHERE bucket_id = 'call-recordings' AND name = _r.storage_path;
    UPDATE public.call_recordings
      SET storage_path = NULL, status = 'expired'
      WHERE id = _r.id;
  END LOOP;

  -- Transcript expiry: delete transcripts & analyses
  DELETE FROM public.call_transcripts
   WHERE recording_id IN (
     SELECT id FROM public.call_recordings WHERE transcript_expires_at < now()
   );
  DELETE FROM public.call_analyses
   WHERE recording_id IN (
     SELECT id FROM public.call_recordings WHERE transcript_expires_at < now()
   );
END $$;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_recordings() FROM PUBLIC, anon, authenticated;

-- Schedule daily at 03:15 UTC
SELECT cron.schedule(
  'call-recordings-cleanup',
  '15 3 * * *',
  $$ SELECT public.cleanup_expired_recordings(); $$
);
