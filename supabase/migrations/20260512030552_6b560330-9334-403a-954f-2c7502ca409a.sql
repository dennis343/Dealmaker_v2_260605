CREATE TABLE IF NOT EXISTS public.call_script_section_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  script_id uuid REFERENCES public.call_scripts(id) ON DELETE SET NULL,
  version_no int,
  session_id uuid REFERENCES public.call_sessions(id) ON DELETE SET NULL,
  case_id uuid,
  section_id text NOT NULL,
  section_title text,
  section_index int,
  entered_at timestamptz NOT NULL DEFAULT now(),
  exited_at timestamptz,
  duration_sec int,
  was_auto boolean NOT NULL DEFAULT false,
  confidence numeric,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_csse_org_script ON public.call_script_section_events(organization_id, script_id, version_no);
CREATE INDEX IF NOT EXISTS idx_csse_session ON public.call_script_section_events(session_id);
CREATE INDEX IF NOT EXISTS idx_csse_user ON public.call_script_section_events(user_id);

ALTER TABLE public.call_script_section_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "csse_select" ON public.call_script_section_events;
CREATE POLICY "csse_select" ON public.call_script_section_events FOR SELECT
  USING (
    public.is_org_member(organization_id) AND (
      user_id = auth.uid()
      OR public.has_permission('view_all_calls', organization_id)
      OR public.is_team_lead_for(user_id, organization_id)
    )
  );

DROP POLICY IF EXISTS "csse_insert" ON public.call_script_section_events;
CREATE POLICY "csse_insert" ON public.call_script_section_events FOR INSERT
  WITH CHECK (public.is_org_member(organization_id) AND user_id = auth.uid());

DROP POLICY IF EXISTS "csse_update" ON public.call_script_section_events;
CREATE POLICY "csse_update" ON public.call_script_section_events FOR UPDATE
  USING (public.is_org_member(organization_id) AND user_id = auth.uid());

-- Aggregat-Views
CREATE OR REPLACE VIEW public.v_script_analytics_summary AS
SELECT
  e.organization_id,
  e.script_id,
  s.name AS script_name,
  s.script_type,
  COUNT(DISTINCT COALESCE(e.session_id::text, e.user_id::text || ':' || date_trunc('hour', e.entered_at)::text)) AS run_count,
  COUNT(DISTINCT e.case_id) AS distinct_deals,
  COUNT(*) FILTER (WHERE e.case_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.deals d WHERE d.id = e.case_id AND d.won_at IS NOT NULL
  )) AS won_events,
  COUNT(*) FILTER (WHERE e.case_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.deals d WHERE d.id = e.case_id AND d.lost_at IS NOT NULL
  )) AS lost_events,
  ROUND(AVG(e.duration_sec)::numeric, 1) AS avg_section_duration_sec,
  SUM(e.duration_sec)::int AS total_seconds,
  COUNT(*) AS section_play_count,
  COUNT(*) FILTER (WHERE e.was_auto) AS auto_jumps,
  ROUND(AVG(e.confidence)::numeric, 2) AS avg_confidence
FROM public.call_script_section_events e
LEFT JOIN public.call_scripts s ON s.id = e.script_id
WHERE e.duration_sec IS NOT NULL
GROUP BY e.organization_id, e.script_id, s.name, s.script_type;

CREATE OR REPLACE VIEW public.v_script_version_comparison AS
SELECT
  e.organization_id,
  e.script_id,
  e.version_no,
  COUNT(DISTINCT COALESCE(e.session_id::text, e.user_id::text || ':' || date_trunc('hour', e.entered_at)::text)) AS run_count,
  COUNT(DISTINCT e.case_id) AS distinct_deals,
  ROUND(
    100.0 * COUNT(DISTINCT e.case_id) FILTER (WHERE EXISTS (
      SELECT 1 FROM public.deals d WHERE d.id = e.case_id AND d.won_at IS NOT NULL
    ))::numeric
    / NULLIF(COUNT(DISTINCT e.case_id), 0),
    1
  ) AS win_rate_pct,
  ROUND(AVG(e.duration_sec)::numeric, 1) AS avg_section_duration_sec,
  SUM(e.duration_sec)::int AS total_seconds,
  COUNT(*) FILTER (WHERE e.was_auto) AS auto_jumps,
  COUNT(*) FILTER (WHERE NOT e.was_auto) AS manual_jumps
FROM public.call_script_section_events e
WHERE e.duration_sec IS NOT NULL AND e.version_no IS NOT NULL
GROUP BY e.organization_id, e.script_id, e.version_no;

CREATE OR REPLACE VIEW public.v_script_section_breakdown AS
SELECT
  e.organization_id,
  e.script_id,
  e.version_no,
  e.section_id,
  e.section_title,
  COUNT(*) AS plays,
  ROUND(AVG(e.duration_sec)::numeric, 1) AS avg_duration_sec,
  COUNT(*) FILTER (WHERE e.duration_sec < 8) AS quick_exits
FROM public.call_script_section_events e
WHERE e.duration_sec IS NOT NULL
GROUP BY e.organization_id, e.script_id, e.version_no, e.section_id, e.section_title;

-- Changelog v0.465
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.465', now(), 'Skript-Performance-Analytics')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM v, (VALUES
  ('Skript-Performance-Analytics', 'Pro Skript & Version siehst du jetzt Run-Anzahl, Ø Sektionsdauer, Abschluss-Quote und schnelle Section-Exits — direkt aus den Live-Calls aggregiert.', 0),
  ('A/B-Vergleich von Skript-Versionen', 'Stelle veröffentlichte Versionen nebeneinander: Welche Version hat die höhere Win-Rate, welche bindet länger im Bedarfs-Block?', 1),
  ('Section-Tracking im Teleprompter', 'Der Teleprompter protokolliert pro Sektion Eintritts- und Austrittszeit sowie ob die KI oder du den Sprung gemacht hast — Basis für alle Auswertungen.', 2)
) AS t(title, description, pos);