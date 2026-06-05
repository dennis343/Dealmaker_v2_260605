
-- 1) Coach Tip Events
CREATE TABLE public.call_script_coach_tip_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  user_id uuid NOT NULL,
  script_id uuid NOT NULL,
  version_no integer,
  case_id uuid,
  section_id text NOT NULL,
  section_title text,
  kind text NOT NULL CHECK (kind IN ('info','warning','opportunity')),
  tip text NOT NULL,
  reason text,
  shown_at timestamptz NOT NULL DEFAULT now(),
  dismissed_at timestamptz,
  feedback text CHECK (feedback IN ('helpful','not_helpful')),
  feedback_at timestamptz,
  seconds_since_section_entered integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_cscte_org_script ON public.call_script_coach_tip_events(organization_id, script_id, version_no);
CREATE INDEX idx_cscte_user ON public.call_script_coach_tip_events(user_id);
CREATE INDEX idx_cscte_case ON public.call_script_coach_tip_events(case_id);

ALTER TABLE public.call_script_coach_tip_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "coach_tips_select_own_or_team_or_admin"
ON public.call_script_coach_tip_events FOR SELECT
USING (
  user_id = auth.uid()
  OR public.is_team_lead_for(user_id, organization_id)
  OR public.has_permission('view_all_calls', organization_id)
);

CREATE POLICY "coach_tips_insert_own"
ON public.call_script_coach_tip_events FOR INSERT
WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));

CREATE POLICY "coach_tips_update_own"
ON public.call_script_coach_tip_events FOR UPDATE
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- 2) Aggregations-View je Skript + Version
CREATE OR REPLACE VIEW public.v_script_coach_analytics AS
SELECT
  e.organization_id,
  e.script_id,
  s.name AS script_name,
  s.script_type::text AS script_type,
  e.version_no,
  COUNT(*)::int AS tip_count,
  COUNT(*) FILTER (WHERE e.feedback = 'helpful')::int AS helpful_count,
  COUNT(*) FILTER (WHERE e.feedback = 'not_helpful')::int AS not_helpful_count,
  COUNT(*) FILTER (WHERE e.feedback IS NOT NULL)::int AS rated_count,
  CASE WHEN COUNT(*) FILTER (WHERE e.feedback IS NOT NULL) > 0
       THEN ROUND(100.0 * COUNT(*) FILTER (WHERE e.feedback = 'helpful')
                  / COUNT(*) FILTER (WHERE e.feedback IS NOT NULL), 1)
       ELSE NULL END AS helpful_rate_pct,
  COUNT(*) FILTER (WHERE e.kind = 'warning')::int AS warnings,
  COUNT(*) FILTER (WHERE e.kind = 'opportunity')::int AS opportunities,
  COUNT(*) FILTER (WHERE e.kind = 'info')::int AS infos,
  ROUND(AVG(e.seconds_since_section_entered)::numeric, 1) AS avg_seconds_to_tip,
  COUNT(DISTINCT e.case_id)::int AS run_count,
  CASE WHEN COUNT(DISTINCT e.case_id) > 0
       THEN ROUND(COUNT(*)::numeric / COUNT(DISTINCT e.case_id), 2)
       ELSE NULL END AS tips_per_run,
  COUNT(DISTINCT d.id) FILTER (WHERE d.won_at IS NOT NULL)::int AS won_deals,
  COUNT(DISTINCT d.id) FILTER (WHERE d.lost_at IS NOT NULL)::int AS lost_deals,
  CASE WHEN COUNT(DISTINCT d.id) FILTER (WHERE d.won_at IS NOT NULL OR d.lost_at IS NOT NULL) > 0
       THEN ROUND(100.0 * COUNT(DISTINCT d.id) FILTER (WHERE d.won_at IS NOT NULL)
                  / COUNT(DISTINCT d.id) FILTER (WHERE d.won_at IS NOT NULL OR d.lost_at IS NOT NULL), 1)
       ELSE NULL END AS win_rate_pct
FROM public.call_script_coach_tip_events e
LEFT JOIN public.call_scripts s ON s.id = e.script_id
LEFT JOIN public.deals d ON d.id = e.case_id
GROUP BY e.organization_id, e.script_id, s.name, s.script_type, e.version_no;

ALTER VIEW public.v_script_coach_analytics SET (security_invoker = true);

-- 3) Changelog v0.466
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.466', now(), 'Coach-Tipp-Feedback & Coach-Auswertungs-Dashboard')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM v, (VALUES
  ('Coach-Tipp Feedback', 'Bewerte Live-Coach-Hinweise im Teleprompter direkt mit 👍 oder 👎 — die Qualität der Tipps wird so messbar und steuerbar.', 0),
  ('Coach-Einsatz-Dashboard', 'Neuer Auswertungsbereich pro Skript & Version: Tipp-Anzahl, Tipps pro Run, Ø Sekunden bis zum Tipp, Hilfsquote und Win-Rate der Calls mit Coach-Einsatz.', 1),
  ('Tipp-Telemetrie im Teleprompter', 'Jeder eingeblendete Tipp wird mit Kind, Sektion, Skriptversion und Eintrittsverzögerung protokolliert — Grundlage für die neue Auswertung.', 2)
) AS t(title, description, pos);
