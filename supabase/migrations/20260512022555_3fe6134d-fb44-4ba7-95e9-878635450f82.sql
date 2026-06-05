ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS auto_tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS last_objections jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS last_buying_signals jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS deal_temperature text,
  ADD COLUMN IF NOT EXISTS auto_tags_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_deals_temperature ON public.deals (organization_id, deal_temperature) WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW public.coaching_rep_stats
WITH (security_invoker = true)
AS
SELECT
  cs.organization_id, cs.user_id,
  COUNT(*)                                           AS calls_total,
  COUNT(*) FILTER (WHERE cs.status = 'analyzed')     AS calls_analyzed,
  AVG(NULLIF(cs.duration_sec,0))::int                AS avg_duration_sec,
  AVG(cs.lead_score_delta)::numeric(10,2)            AS avg_score_delta,
  COUNT(*) FILTER (WHERE cs.lead_score_delta >= 5)   AS positive_calls,
  COUNT(*) FILTER (WHERE cs.lead_score_delta <= -5)  AS negative_calls,
  COUNT(*) FILTER (WHERE cs.started_at >= now() - interval '30 days') AS calls_30d,
  MAX(cs.started_at)                                 AS last_call_at
FROM public.call_sessions cs
GROUP BY cs.organization_id, cs.user_id;

CREATE OR REPLACE VIEW public.coaching_rep_objections
WITH (security_invoker = true)
AS
SELECT
  cs.organization_id, cs.user_id,
  lower(trim(elem->>'type'))                         AS objection_type,
  COUNT(*)                                           AS occurrences,
  COUNT(*) FILTER (WHERE cs.lead_score_delta < 0)    AS lost_after,
  ROUND(100.0 * COUNT(*) FILTER (WHERE cs.lead_score_delta < 0) / NULLIF(COUNT(*),0), 1) AS fail_rate_pct
FROM public.call_sessions cs
CROSS JOIN LATERAL jsonb_array_elements(COALESCE(cs.analysis->'key_objections','[]'::jsonb)) elem
WHERE cs.started_at >= now() - interval '30 days'
  AND elem ? 'type'
GROUP BY cs.organization_id, cs.user_id, lower(trim(elem->>'type'));

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.458', now(), 'Auto-Tagging aus Calls, Coaching-Report pro Vertriebler, robustere STT-Pipeline')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature'::text,     'Auto-Tagging aus Calls',           'Einwände, Kaufsignale & Deal-Temperatur fließen nach jedem Call automatisch in die Lead-Karte.', 1),
  ('feature'::text,     'Coaching-Report pro Vertriebler',  'Neuer Admin-Bereich: Calls/30T, Score-Delta, häufigste Einwände & deren Fail-Rate.', 2),
  ('improvement'::text, 'Robustere Telefon-Transkription',  'Optionaler Deepgram-Pfad (nova-3, deutsch, Diarization) als Primär-Engine; fällt sonst auf Lovable AI Gateway zurück.', 3),
  ('improvement'::text, 'Mobile Polish Lead-Karten',        'Sektions-Karte kompakter & touch-freundlicher auf Smartphones.', 4)
) c(category, title, description, position);