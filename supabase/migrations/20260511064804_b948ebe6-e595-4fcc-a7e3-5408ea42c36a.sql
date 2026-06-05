-- 1) Queue table
CREATE TABLE IF NOT EXISTS public.analytics_linkedin_conversion_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  li_fat_id text,
  email_sha256 text,
  conversion_name text NOT NULL DEFAULT 'LeadWon',
  conversion_time timestamptz NOT NULL DEFAULT now(),
  conversion_value numeric(10,2),
  status text NOT NULL DEFAULT 'pending',
  uploaded_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_liconv_org ON public.analytics_linkedin_conversion_queue(organization_id);
CREATE INDEX IF NOT EXISTS idx_liconv_status ON public.analytics_linkedin_conversion_queue(status);

ALTER TABLE public.analytics_linkedin_conversion_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "liconv_select_org" ON public.analytics_linkedin_conversion_queue;
CREATE POLICY "liconv_select_org" ON public.analytics_linkedin_conversion_queue
  FOR SELECT USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "liconv_admin_all" ON public.analytics_linkedin_conversion_queue;
CREATE POLICY "liconv_admin_all" ON public.analytics_linkedin_conversion_queue
  FOR ALL
  USING (public.has_permission('manage_organization', organization_id))
  WITH CHECK (public.has_permission('manage_organization', organization_id));

-- 2) Trigger: enqueue on won
CREATE OR REPLACE FUNCTION public.trg_deal_won_enqueue_liconv()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  _li text;
  _email text;
  _email_hash text;
BEGIN
  IF NEW.won_at IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.won_at IS NOT NULL THEN RETURN NEW; END IF;

  SELECT li_fat_id INTO _li
  FROM public.analytics_lead_touchpoints
  WHERE deal_id = NEW.id AND li_fat_id IS NOT NULL
  ORDER BY occurred_at DESC NULLS LAST
  LIMIT 1;

  SELECT lower(trim(email)) INTO _email
  FROM public.contacts WHERE id = NEW.contact_id;

  IF _email IS NOT NULL AND length(_email) > 0 THEN
    _email_hash := encode(extensions.digest(_email, 'sha256'), 'hex');
  END IF;

  IF _li IS NULL AND _email_hash IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.analytics_linkedin_conversion_queue
    (organization_id, deal_id, li_fat_id, email_sha256,
     conversion_name, conversion_time, conversion_value, status)
  VALUES
    (NEW.organization_id, NEW.id, _li, _email_hash,
     'LeadWon', NEW.won_at, NEW.debt_amount, 'pending');

  RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.trg_deal_won_enqueue_liconv() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_deals_won_liconv ON public.deals;
CREATE TRIGGER trg_deals_won_liconv
AFTER INSERT OR UPDATE OF won_at ON public.deals
FOR EACH ROW EXECUTE FUNCTION public.trg_deal_won_enqueue_liconv();

-- 3) Cron job (15 minutes) -> linkedin-conversion-upload route
DO $cron$
BEGIN
  BEGIN
    PERFORM cron.unschedule('linkedin-conversion-upload-15min');
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  PERFORM cron.schedule(
    'linkedin-conversion-upload-15min',
    '*/15 * * * *',
    $job$
      SELECT net.http_post(
        url := 'https://verbracken-lead-compass.lovable.app/api/public/hooks/linkedin-conversion-upload',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp3ZHpjenJzcHlzd3ZiY29xY2FtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgxNTQ1MDcsImV4cCI6MjA5MzczMDUwN30.vYL-NKGE-zsm5iVK_j4l_lzgCJR7VwtHm1eKNCBaatw'
        ),
        body := '{}'::jsonb
      );
    $job$
  );
END $cron$;

-- 4) Version + Changelog
INSERT INTO public.app_versions (version, summary)
VALUES ('0.406', 'LinkedIn Conversions API: Won-Trigger, Queue & 15-Min-Upload-Cron')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category,
  'LinkedIn Conversions API – Outbound aktiviert',
  'Gewonnene Deals werden automatisch an LinkedIn (Conversions API) übertragen. Match über li_fat_id oder gehashte E-Mail. Ein Cron-Job lädt alle 15 Minuten die offenen Conversions hoch.',
  10
FROM public.app_versions v WHERE v.version = '0.406'
AND NOT EXISTS (SELECT 1 FROM public.changelog_entries ce WHERE ce.version_id = v.id AND ce.title LIKE 'LinkedIn Conversions API%');

INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'security'::changelog_category,
  'Org-RLS für LinkedIn-Queue',
  'Neue Tabelle analytics_linkedin_conversion_queue ist mit RLS abgesichert (Org-Mitglieder lesen, Admins verwalten).',
  20
FROM public.app_versions v WHERE v.version = '0.406'
AND NOT EXISTS (SELECT 1 FROM public.changelog_entries ce WHERE ce.version_id = v.id AND ce.title LIKE 'Org-RLS für LinkedIn-Queue%');