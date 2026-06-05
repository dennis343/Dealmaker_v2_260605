ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS form_type text;
CREATE INDEX IF NOT EXISTS idx_deals_form_type ON public.deals(organization_id, form_type) WHERE form_type IS NOT NULL;

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.557', now(), 'Marketing-Webhook akzeptiert form_type')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Marketing-Webhook erweitert',
       'Der CAM-Lead-Webhook nimmt jetzt das Feld form_type entgegen (z. B. consultation_modal, contact_form) und speichert es 1:1 am Deal. Alle bisherigen Felder bleiben unverändert.',
       1
FROM v;