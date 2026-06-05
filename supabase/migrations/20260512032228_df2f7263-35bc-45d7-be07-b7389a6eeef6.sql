CREATE OR REPLACE VIEW public.v_script_coach_section_heatmap
WITH (security_invoker = true) AS
SELECT
  e.organization_id,
  e.script_id,
  e.version_no,
  e.section_id,
  COALESCE(MAX(e.section_title), e.section_id) AS section_title,
  COUNT(*)::int AS tip_count,
  COUNT(*) FILTER (WHERE e.kind = 'warning')::int AS warnings,
  COUNT(*) FILTER (WHERE e.kind = 'opportunity')::int AS opportunities,
  COUNT(*) FILTER (WHERE e.kind = 'info')::int AS infos,
  COUNT(*) FILTER (WHERE e.feedback = 'helpful')::int AS helpful_count,
  COUNT(*) FILTER (WHERE e.feedback = 'not_helpful')::int AS not_helpful_count,
  COUNT(*) FILTER (WHERE e.feedback IS NOT NULL)::int AS rated_count,
  CASE WHEN COUNT(*) FILTER (WHERE e.feedback IS NOT NULL) > 0
       THEN ROUND(100.0 * COUNT(*) FILTER (WHERE e.feedback = 'helpful')
                  / COUNT(*) FILTER (WHERE e.feedback IS NOT NULL), 1)
       ELSE NULL END AS helpful_rate_pct,
  ROUND(AVG(e.seconds_since_section_entered)::numeric, 1) AS avg_seconds_to_tip
FROM public.call_script_coach_tip_events e
GROUP BY e.organization_id, e.script_id, e.version_no, e.section_id;

CREATE OR REPLACE VIEW public.v_script_coach_timeline
WITH (security_invoker = true) AS
SELECT
  e.organization_id,
  e.script_id,
  e.version_no,
  date_trunc('day', e.shown_at)::date AS day,
  COUNT(*)::int AS tip_count,
  COUNT(*) FILTER (WHERE e.feedback = 'helpful')::int AS helpful_count,
  COUNT(*) FILTER (WHERE e.feedback = 'not_helpful')::int AS not_helpful_count,
  COUNT(*) FILTER (WHERE e.feedback IS NOT NULL)::int AS rated_count,
  CASE WHEN COUNT(*) FILTER (WHERE e.feedback IS NOT NULL) > 0
       THEN ROUND(100.0 * COUNT(*) FILTER (WHERE e.feedback = 'helpful')
                  / COUNT(*) FILTER (WHERE e.feedback IS NOT NULL), 1)
       ELSE NULL END AS helpful_rate_pct
FROM public.call_script_coach_tip_events e
GROUP BY e.organization_id, e.script_id, e.version_no, date_trunc('day', e.shown_at);

GRANT SELECT ON public.v_script_coach_section_heatmap TO authenticated;
GRANT SELECT ON public.v_script_coach_timeline TO authenticated;