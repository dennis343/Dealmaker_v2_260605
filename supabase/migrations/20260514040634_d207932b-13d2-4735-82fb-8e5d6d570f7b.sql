
-- Live Coach: Bildschirm-Analyse (additive Spalten für spätere Auswertung).
-- Hinweis: Im Live-Betrieb werden Screenshots NICHT persistiert (siehe Datenschutz-Hinweis).
ALTER TABLE public.live_call_intelligence_snapshots
  ADD COLUMN IF NOT EXISTS screen_analyzed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS screen_content_type text,
  ADD COLUMN IF NOT EXISTS screen_content_summary text,
  ADD COLUMN IF NOT EXISTS screen_coaching_hint text;
