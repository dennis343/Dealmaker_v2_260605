ALTER TABLE public.analytics_webhook_log
  ADD COLUMN IF NOT EXISTS unmapped_fields jsonb,
  ADD COLUMN IF NOT EXISTS note text;

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.558', now(), 'Webhook-Log zeigt unverknüpfte Felder')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Pass-through-Felder im Webhook-Log',
       'Eingehende Marketing-Webhook-Payloads werden vollständig in raw_payload gespeichert. Felder, die noch nicht direkt mit einer Datenbank-Spalte verknüpft sind, werden jetzt zusätzlich in unmapped_fields ausgewiesen und im Admin-Bereich (Analytics → Webhook-Log) als Hinweis angezeigt.',
       1
FROM v;