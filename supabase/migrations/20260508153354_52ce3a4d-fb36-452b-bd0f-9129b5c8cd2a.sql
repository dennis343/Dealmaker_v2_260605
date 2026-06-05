
CREATE TABLE IF NOT EXISTS public.live_call_intelligence_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  recording_id uuid NULL REFERENCES public.call_recordings(id) ON DELETE CASCADE,
  case_id uuid NULL,
  user_id uuid NOT NULL,
  session_key text NOT NULL,
  ts_seconds integer NOT NULL DEFAULT 0,
  conversation_quality_score integer,
  closing_probability integer,
  appointment_probability integer,
  resistance_level integer,
  stress_indicator_level integer,
  positive_signal_level integer,
  seller_dominance integer,
  customer_openness integer,
  detected_signals jsonb NOT NULL DEFAULT '[]'::jsonb,
  detected_objection text,
  detected_buying_signal text,
  current_risk text,
  recommended_action text,
  suggested_phrase text,
  confidence numeric(3,2),
  explanation text,
  transcript_delta text,
  model_used text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lcis_session ON public.live_call_intelligence_snapshots(session_key, created_at);
CREATE INDEX IF NOT EXISTS idx_lcis_org_user ON public.live_call_intelligence_snapshots(organization_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lcis_recording ON public.live_call_intelligence_snapshots(recording_id);

ALTER TABLE public.live_call_intelligence_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lcis insert own"
ON public.live_call_intelligence_snapshots FOR INSERT
TO authenticated
WITH CHECK (
  public.is_org_member(organization_id)
  AND user_id = auth.uid()
);

CREATE POLICY "lcis select own or audit"
ON public.live_call_intelligence_snapshots FOR SELECT
TO authenticated
USING (
  public.is_org_member(organization_id) AND (
    user_id = auth.uid()
    OR public.is_team_lead_for(user_id, organization_id)
    OR public.has_permission('view_all_calls', organization_id)
  )
);

WITH v AS (
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.352', 'Live Call Intelligence (Live-Gesprächsradar)', now())
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.body, t.pos
FROM v, (VALUES
  ('Live Call Intelligence (Live-Gesprächsradar)',
   'Neues Modul für Echtzeit-Coaching während laufender Anrufe: Live-Scores für Gesprächsqualität, Closing-/Terminwahrscheinlichkeit, Widerstand, Stressindikatoren, positive Signale und Verkäufer-Dominanz; konkrete nächste beste Aktion und Beispielsatz alle 15s. Compliance-konform formuliert als Wirkungseinschätzung, keine Emotionsdiagnose.',
   0),
  ('Live-Snapshot-Audit',
   'Alle Live-Snapshots werden organisationsweit gespeichert und sind für Team-Leads bzw. Audit-Berechtigte einsehbar.',
   1)
) AS t(title, body, pos);
