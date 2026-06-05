-- ===========================================================
-- TEAMS
-- ===========================================================
CREATE TABLE public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  name text NOT NULL,
  lead_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_teams_org ON public.teams(organization_id);
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY teams_select ON public.teams FOR SELECT
  USING (is_org_member(organization_id));
CREATE POLICY teams_manage ON public.teams FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_users', organization_id));

CREATE TRIGGER trg_teams_updated BEFORE UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===========================================================
-- TEAM MEMBERS
-- ===========================================================
CREATE TABLE public.team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);
CREATE INDEX idx_team_members_user ON public.team_members(user_id);
CREATE INDEX idx_team_members_org ON public.team_members(organization_id);
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY tm_select ON public.team_members FOR SELECT
  USING (is_org_member(organization_id));
CREATE POLICY tm_manage ON public.team_members FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_users', organization_id));

-- ===========================================================
-- HELPER: is_team_lead_for(user_id, org_id)
-- True if auth.uid() is the team lead of any team containing _user_id
-- ===========================================================
CREATE OR REPLACE FUNCTION public.is_team_lead_for(_user_id uuid, _org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.teams t
    JOIN public.team_members tm ON tm.team_id = t.id
    WHERE t.organization_id = _org_id
      AND t.lead_user_id = auth.uid()
      AND tm.user_id = _user_id
  )
$$;

-- ===========================================================
-- RECORDING POLICIES
-- mode: off | optional | required
-- Scope: lead_source OR pipeline (one of them set), org-wide fallback if both null
-- ===========================================================
CREATE TYPE public.recording_mode AS ENUM ('off', 'optional', 'required');

CREATE TABLE public.recording_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  lead_source_id uuid,
  pipeline_id uuid,
  mode public.recording_mode NOT NULL DEFAULT 'off',
  consent_required_for_analysis boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rp_scope_unique UNIQUE (organization_id, lead_source_id, pipeline_id)
);
CREATE INDEX idx_rp_org ON public.recording_policies(organization_id);
ALTER TABLE public.recording_policies ENABLE ROW LEVEL SECURITY;

CREATE POLICY rp_select ON public.recording_policies FOR SELECT
  USING (is_org_member(organization_id));
CREATE POLICY rp_manage ON public.recording_policies FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_recording_policies', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_recording_policies', organization_id));

CREATE TRIGGER trg_rp_updated BEFORE UPDATE ON public.recording_policies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===========================================================
-- CALL CONSENTS
-- ===========================================================
CREATE TABLE public.call_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  contact_id uuid,
  case_id uuid,
  granted_by_user_id uuid NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'verbal_in_call',
  consent_text text,
  recording_allowed boolean NOT NULL DEFAULT false,
  analysis_allowed boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_consents_contact ON public.call_consents(contact_id);
CREATE INDEX idx_consents_org ON public.call_consents(organization_id);
ALTER TABLE public.call_consents ENABLE ROW LEVEL SECURITY;

CREATE POLICY cc_select ON public.call_consents FOR SELECT
  USING (is_org_member(organization_id));
CREATE POLICY cc_insert ON public.call_consents FOR INSERT
  WITH CHECK (is_org_member(organization_id) AND granted_by_user_id = auth.uid());
CREATE POLICY cc_update ON public.call_consents FOR UPDATE
  USING (is_org_member(organization_id) AND has_permission('manage_recording_policies', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_recording_policies', organization_id));

-- ===========================================================
-- CALL RECORDINGS
-- ===========================================================
CREATE TYPE public.recording_status AS ENUM ('pending', 'uploaded', 'transcribed', 'analyzed', 'failed', 'expired');

CREATE TABLE public.call_recordings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  call_activity_id uuid,
  user_id uuid NOT NULL,
  contact_id uuid,
  case_id uuid,
  consent_id uuid REFERENCES public.call_consents(id),
  storage_path text,
  mime_type text,
  duration_seconds integer,
  size_bytes bigint,
  status public.recording_status NOT NULL DEFAULT 'pending',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  audio_expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  transcript_expires_at timestamptz NOT NULL DEFAULT (now() + interval '365 days'),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_cr_org_started ON public.call_recordings(organization_id, started_at DESC);
CREATE INDEX idx_cr_user ON public.call_recordings(user_id);
CREATE INDEX idx_cr_case ON public.call_recordings(case_id);
ALTER TABLE public.call_recordings ENABLE ROW LEVEL SECURITY;

-- View: own + team-lead-of + admin
CREATE POLICY cr_select ON public.call_recordings FOR SELECT
  USING (
    is_org_member(organization_id) AND (
      user_id = auth.uid()
      OR has_permission('view_all_calls', organization_id)
      OR is_team_lead_for(user_id, organization_id)
    )
  );

-- Insert: only own (server may use service role for system inserts)
CREATE POLICY cr_insert ON public.call_recordings FOR INSERT
  WITH CHECK (is_org_member(organization_id) AND user_id = auth.uid());

-- Update: admin or owner (limited fields enforced in app layer)
CREATE POLICY cr_update ON public.call_recordings FOR UPDATE
  USING (
    is_org_member(organization_id) AND (
      user_id = auth.uid() OR has_permission('view_all_calls', organization_id)
    )
  );

-- Delete: only admin
CREATE POLICY cr_delete ON public.call_recordings FOR DELETE
  USING (is_org_member(organization_id) AND has_permission('view_all_calls', organization_id));

CREATE TRIGGER trg_cr_updated BEFORE UPDATE ON public.call_recordings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===========================================================
-- STORAGE BUCKET (private)
-- ===========================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('call-recordings', 'call-recordings', false)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: read via signed URLs from server only.
-- Allow authenticated users to read objects whose first folder == their org_id AND they have view rights via call_recordings.
CREATE POLICY "call_rec_obj_select" ON storage.objects FOR SELECT
  USING (
    bucket_id = 'call-recordings'
    AND EXISTS (
      SELECT 1 FROM public.call_recordings cr
      WHERE cr.storage_path = storage.objects.name
        AND is_org_member(cr.organization_id)
        AND (
          cr.user_id = auth.uid()
          OR has_permission('view_all_calls', cr.organization_id)
          OR is_team_lead_for(cr.user_id, cr.organization_id)
        )
    )
  );

-- No client insert/update/delete on storage objects — server uses service role
CREATE POLICY "call_rec_obj_no_client_insert" ON storage.objects FOR INSERT
  TO authenticated WITH CHECK (bucket_id <> 'call-recordings');
CREATE POLICY "call_rec_obj_no_client_update" ON storage.objects FOR UPDATE
  TO authenticated USING (bucket_id <> 'call-recordings');
CREATE POLICY "call_rec_obj_no_client_delete" ON storage.objects FOR DELETE
  TO authenticated USING (bucket_id <> 'call-recordings');

-- ===========================================================
-- MODULE STATUS feature flag bootstrap (per org, default disabled)
-- ===========================================================
INSERT INTO public.module_status (organization_id, module_key, module_name, enabled, status)
SELECT id, 'call_intelligence', 'Call Intelligence', false, 'unknown'
FROM public.organizations
ON CONFLICT DO NOTHING;