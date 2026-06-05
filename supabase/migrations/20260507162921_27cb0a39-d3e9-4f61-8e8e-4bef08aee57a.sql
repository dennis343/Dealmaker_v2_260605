
CREATE TABLE public.call_coaching (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  recording_id UUID NOT NULL UNIQUE REFERENCES public.call_recordings(id) ON DELETE CASCADE,
  overall_score INT,
  objection_handling_score INT,
  discovery_score INT,
  closing_score INT,
  strengths TEXT[] DEFAULT '{}',
  weaknesses TEXT[] DEFAULT '{}',
  coaching_tips JSONB DEFAULT '[]'::jsonb,
  objections JSONB DEFAULT '[]'::jsonb,
  self_assessment TEXT,
  manager_notes TEXT,
  manager_notes_by UUID,
  manager_notes_at TIMESTAMPTZ,
  model_used TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_call_coaching_org ON public.call_coaching(organization_id);
CREATE INDEX idx_call_coaching_recording ON public.call_coaching(recording_id);

ALTER TABLE public.call_coaching ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER trg_call_coaching_updated_at
  BEFORE UPDATE ON public.call_coaching
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Helper: can current user access a recording?
CREATE OR REPLACE FUNCTION public.can_access_recording(_recording_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.call_recordings r
    WHERE r.id = _recording_id
      AND (
        r.user_id = auth.uid()
        OR public.is_team_lead_for(r.user_id, r.organization_id)
        OR public.has_permission('view_all_calls', r.organization_id)
      )
  )
$$;

REVOKE EXECUTE ON FUNCTION public.can_access_recording(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.can_access_recording(uuid) TO authenticated;

CREATE POLICY "coaching_select_visible"
  ON public.call_coaching FOR SELECT TO authenticated
  USING (public.can_access_recording(recording_id));

CREATE POLICY "coaching_insert_service"
  ON public.call_coaching FOR INSERT TO authenticated
  WITH CHECK (public.can_access_recording(recording_id));

CREATE POLICY "coaching_update_self_or_manager"
  ON public.call_coaching FOR UPDATE TO authenticated
  USING (public.can_access_recording(recording_id))
  WITH CHECK (public.can_access_recording(recording_id));
