
-- ============================================================
-- Live Call Intelligence schema
-- ============================================================

-- Playbooks
CREATE TABLE public.playbooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_playbooks_org ON public.playbooks(organization_id);

-- Playbook entries (Einwand-Karten)
CREATE TABLE public.playbook_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  playbook_id uuid NOT NULL REFERENCES public.playbooks(id) ON DELETE CASCADE,
  objection_type text NOT NULL CHECK (objection_type IN ('preis','timing','bedarf','vertrauen','wettbewerb','intern','sonstiges')),
  trigger_phrases text[] NOT NULL DEFAULT '{}',
  responses jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  usage_count int NOT NULL DEFAULT 0,
  helpful_count int NOT NULL DEFAULT 0,
  unhelpful_count int NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_playbook_entries_playbook ON public.playbook_entries(playbook_id);
CREATE INDEX idx_playbook_entries_org ON public.playbook_entries(organization_id);

-- Call sessions
CREATE TABLE public.call_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  user_id uuid NOT NULL,
  twilio_call_sid text UNIQUE,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  duration_sec int,
  transcript jsonb NOT NULL DEFAULT '[]'::jsonb,
  analysis jsonb,
  lead_score_delta int,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_call_sessions_org ON public.call_sessions(organization_id);
CREATE INDEX idx_call_sessions_deal ON public.call_sessions(deal_id);
CREATE INDEX idx_call_sessions_user ON public.call_sessions(user_id);
CREATE INDEX idx_call_sessions_started ON public.call_sessions(started_at DESC);

-- Call events
CREATE TABLE public.call_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.call_sessions(id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  event_type text NOT NULL CHECK (event_type IN ('emotion','objection','buying_signal','hint','transcript')),
  emotion text,
  emotion_confidence float,
  motivation text,
  objection_detected boolean NOT NULL DEFAULT false,
  objection_type text,
  objection_phrase text,
  buying_signal boolean NOT NULL DEFAULT false,
  urgency int,
  coaching_hint text,
  transcript_segment text,
  playbook_entry_id uuid REFERENCES public.playbook_entries(id) ON DELETE SET NULL,
  rep_feedback text CHECK (rep_feedback IN ('helpful','unhelpful')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_call_events_session ON public.call_events(session_id, occurred_at);
CREATE INDEX idx_call_events_org ON public.call_events(organization_id);
CREATE INDEX idx_call_events_playbook_entry ON public.call_events(playbook_entry_id) WHERE playbook_entry_id IS NOT NULL;

-- Knowledge suggestions
CREATE TABLE public.knowledge_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.call_sessions(id) ON DELETE SET NULL,
  suggested_by_type text NOT NULL CHECK (suggested_by_type IN ('rep','ai')),
  suggested_by_user uuid,
  objection_phrase text,
  objection_type text CHECK (objection_type IS NULL OR objection_type IN ('preis','timing','bedarf','vertrauen','wettbewerb','intern','sonstiges')),
  trigger_phrases text[] NOT NULL DEFAULT '{}',
  responses jsonb NOT NULL DEFAULT '[]'::jsonb,
  context_excerpt text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  rejection_reason text,
  target_playbook_id uuid REFERENCES public.playbooks(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_knowledge_suggestions_org_status ON public.knowledge_suggestions(organization_id, status);

-- updated_at triggers
CREATE TRIGGER trg_playbooks_updated BEFORE UPDATE ON public.playbooks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_playbook_entries_updated BEFORE UPDATE ON public.playbook_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_call_sessions_updated BEFORE UPDATE ON public.call_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_knowledge_suggestions_updated BEFORE UPDATE ON public.knowledge_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- RLS
-- ============================================================
ALTER TABLE public.playbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playbook_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_suggestions ENABLE ROW LEVEL SECURITY;

-- Playbooks: org members read, manage_playbooks write
CREATE POLICY playbooks_select ON public.playbooks
  FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY playbooks_insert ON public.playbooks
  FOR INSERT WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id));
CREATE POLICY playbooks_update ON public.playbooks
  FOR UPDATE USING (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id));
CREATE POLICY playbooks_delete ON public.playbooks
  FOR DELETE USING (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id));

CREATE POLICY playbook_entries_select ON public.playbook_entries
  FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY playbook_entries_insert ON public.playbook_entries
  FOR INSERT WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id));
CREATE POLICY playbook_entries_update ON public.playbook_entries
  FOR UPDATE USING (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id));
CREATE POLICY playbook_entries_delete ON public.playbook_entries
  FOR DELETE USING (public.is_org_member(organization_id) AND public.has_permission('manage_playbooks', organization_id));

-- Call sessions: own + view_all_calls
CREATE POLICY call_sessions_select ON public.call_sessions
  FOR SELECT USING (
    public.is_org_member(organization_id) AND (
      user_id = auth.uid()
      OR public.has_permission('view_all_calls', organization_id)
      OR public.is_team_lead_for(user_id, organization_id)
    )
  );
CREATE POLICY call_sessions_insert ON public.call_sessions
  FOR INSERT WITH CHECK (public.is_org_member(organization_id) AND user_id = auth.uid());
CREATE POLICY call_sessions_update ON public.call_sessions
  FOR UPDATE USING (
    public.is_org_member(organization_id) AND (
      user_id = auth.uid() OR public.has_permission('view_all_calls', organization_id)
    )
  );

CREATE POLICY call_events_select ON public.call_events
  FOR SELECT USING (
    public.is_org_member(organization_id) AND EXISTS (
      SELECT 1 FROM public.call_sessions s
      WHERE s.id = call_events.session_id
        AND (s.user_id = auth.uid()
             OR public.has_permission('view_all_calls', organization_id)
             OR public.is_team_lead_for(s.user_id, organization_id))
    )
  );
CREATE POLICY call_events_insert ON public.call_events
  FOR INSERT WITH CHECK (
    public.is_org_member(organization_id) AND EXISTS (
      SELECT 1 FROM public.call_sessions s
      WHERE s.id = call_events.session_id AND s.user_id = auth.uid()
    )
  );
CREATE POLICY call_events_update ON public.call_events
  FOR UPDATE USING (
    public.is_org_member(organization_id) AND EXISTS (
      SELECT 1 FROM public.call_sessions s
      WHERE s.id = call_events.session_id AND s.user_id = auth.uid()
    )
  );

-- Knowledge suggestions: org members read, anyone in org can create, only approvers update
CREATE POLICY knowledge_suggestions_select ON public.knowledge_suggestions
  FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY knowledge_suggestions_insert ON public.knowledge_suggestions
  FOR INSERT WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY knowledge_suggestions_update ON public.knowledge_suggestions
  FOR UPDATE USING (
    public.is_org_member(organization_id)
    AND public.has_permission('approve_knowledge_suggestions', organization_id)
  )
  WITH CHECK (
    public.is_org_member(organization_id)
    AND public.has_permission('approve_knowledge_suggestions', organization_id)
  );

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.call_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.call_sessions;
ALTER TABLE public.call_events REPLICA IDENTITY FULL;
ALTER TABLE public.call_sessions REPLICA IDENTITY FULL;
