-- Sparring Sessions — Realtime Voice-Sparring + Rollentausch (Phase 3)
CREATE TABLE public.sparring_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  framework TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'sales' CHECK (mode IN ('sales','role_swap')),
  difficulty SMALLINT NOT NULL DEFAULT 3 CHECK (difficulty BETWEEN 1 AND 5),
  scenario TEXT,
  duration_sec INTEGER NOT NULL DEFAULT 0 CHECK (duration_sec >= 0 AND duration_sec <= 7200),
  transcript JSONB NOT NULL DEFAULT '[]'::jsonb,
  voice_metrics JSONB,
  evaluation JSONB,
  overall_score SMALLINT CHECK (overall_score BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','aborted')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sparring_sessions_org ON public.sparring_sessions(organization_id, created_at DESC);
CREATE INDEX idx_sparring_sessions_user ON public.sparring_sessions(user_id, created_at DESC);

ALTER TABLE public.sparring_sessions ENABLE ROW LEVEL SECURITY;

-- User can read own sessions; org admins/super-admins can read all in their org
CREATE POLICY "sparring_select_own_or_admin"
  ON public.sparring_sessions
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM organization_members m
      JOIN roles r ON r.id = m.role_id
      WHERE m.user_id = auth.uid()
        AND m.organization_id = sparring_sessions.organization_id
        AND m.status = 'active'
        AND r.name IN ('Super Admin','Admin')
    )
  );

CREATE POLICY "sparring_insert_own"
  ON public.sparring_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND is_org_member(organization_id));

CREATE POLICY "sparring_update_own"
  ON public.sparring_sessions
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "sparring_delete_own"
  ON public.sparring_sessions
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

CREATE TRIGGER trg_sparring_sessions_updated_at
  BEFORE UPDATE ON public.sparring_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();