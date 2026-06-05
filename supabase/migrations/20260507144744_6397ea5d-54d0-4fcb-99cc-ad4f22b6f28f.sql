-- ============= Custom field definitions =============
DO $$ BEGIN
  CREATE TYPE public.custom_field_type AS ENUM ('text','textarea','number','date','datetime','boolean','select','multi_select','email','phone','url','currency');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.custom_field_entity AS ENUM ('deal','contact');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.custom_field_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  entity public.custom_field_entity NOT NULL DEFAULT 'deal',
  field_key text NOT NULL,
  label text NOT NULL,
  field_type public.custom_field_type NOT NULL DEFAULT 'text',
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  description text,
  is_required boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  position integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id, entity, field_key)
);

ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cfd_select ON public.custom_field_definitions;
CREATE POLICY cfd_select ON public.custom_field_definitions FOR SELECT
  USING (is_org_member(organization_id));

DROP POLICY IF EXISTS cfd_manage ON public.custom_field_definitions;
CREATE POLICY cfd_manage ON public.custom_field_definitions FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_system_settings'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_system_settings'));

-- ============= Custom field values =============
CREATE TABLE IF NOT EXISTS public.custom_field_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  field_id uuid NOT NULL REFERENCES public.custom_field_definitions(id) ON DELETE CASCADE,
  entity public.custom_field_entity NOT NULL,
  entity_id uuid NOT NULL,
  value jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(field_id, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_cfv_entity ON public.custom_field_values(entity, entity_id);

ALTER TABLE public.custom_field_values ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cfv_select ON public.custom_field_values;
CREATE POLICY cfv_select ON public.custom_field_values FOR SELECT
  USING (is_org_member(organization_id));

DROP POLICY IF EXISTS cfv_write ON public.custom_field_values;
CREATE POLICY cfv_write ON public.custom_field_values FOR ALL
  USING (is_org_member(organization_id) AND has_permission('edit_leads'))
  WITH CHECK (is_org_member(organization_id) AND has_permission('edit_leads'));

CREATE OR REPLACE FUNCTION public.touch_updated_at_cf() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_cfd_touch ON public.custom_field_definitions;
CREATE TRIGGER trg_cfd_touch BEFORE UPDATE ON public.custom_field_definitions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at_cf();
DROP TRIGGER IF EXISTS trg_cfv_touch ON public.custom_field_values;
CREATE TRIGGER trg_cfv_touch BEFORE UPDATE ON public.custom_field_values
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at_cf();

-- ============= Seed standard CRM fields per organization =============
INSERT INTO public.custom_field_definitions (organization_id, entity, field_key, label, field_type, options, position, description)
SELECT o.id, 'deal', x.field_key, x.label, x.field_type::custom_field_type, x.options::jsonb, x.position, x.description
FROM public.organizations o
CROSS JOIN (VALUES
  ('industry',            'Branche',                 'select', '["Finanzen","Handel","Industrie","IT","Gesundheit","Bildung","Sonstiges"]', 10, 'Standard-Branchenklassifizierung'),
  ('company_name',        'Firma',                   'text',         '[]', 20, 'Firmenname falls juristische Person'),
  ('company_size',        'Unternehmensgröße',       'select', '["1-10","11-50","51-200","201-1000","1000+"]', 30, 'Mitarbeiterzahl'),
  ('annual_revenue',      'Jahresumsatz (€)',        'currency',     '[]', 40, 'Geschätzter Jahresumsatz'),
  ('lead_source_detail',  'Lead-Quelle (Detail)',    'text',         '[]', 50, 'Detailierte Quelle'),
  ('referrer_name',       'Empfohlen von',           'text',         '[]', 60, 'Wer hat den Lead empfohlen?'),
  ('preferred_contact',   'Bevorzugter Kontaktweg',  'select', '["E-Mail","Telefon","WhatsApp","Brief"]', 70, NULL),
  ('best_time_to_call',   'Bester Anrufzeitpunkt',   'select', '["Vormittag","Mittag","Nachmittag","Abend"]', 80, NULL),
  ('language',            'Sprache',                 'select', '["Deutsch","Englisch","Türkisch","Russisch","Polnisch","Sonstige"]', 90, NULL),
  ('marital_status',      'Familienstand',           'select', '["ledig","verheiratet","geschieden","verwitwet","getrennt"]', 100, NULL),
  ('children_count',      'Anzahl Kinder',           'number',       '[]', 110, NULL),
  ('employment_status',   'Beschäftigungsstatus',    'select', '["angestellt","selbstständig","arbeitslos","Rentner","Student","sonstiges"]', 120, NULL),
  ('monthly_income',      'Monatl. Nettoeinkommen (€)','currency',   '[]', 130, NULL),
  ('housing_status',      'Wohnsituation',           'select', '["Eigentum","Miete","bei Eltern","WG","sonstiges"]', 140, NULL),
  ('address_street',      'Straße & Nr.',            'text',         '[]', 150, NULL),
  ('address_zip',         'PLZ',                     'text',         '[]', 160, NULL),
  ('address_city',        'Ort',                     'text',         '[]', 170, NULL),
  ('birthday',            'Geburtsdatum',            'date',         '[]', 180, NULL),
  ('next_followup',       'Nächster Follow-up',      'datetime',     '[]', 190, NULL),
  ('gdpr_consent',        'DSGVO-Einwilligung',      'boolean',      '[]', 200, 'Einwilligung zur Datenverarbeitung'),
  ('marketing_opt_in',    'Marketing-Einwilligung',  'boolean',      '[]', 210, NULL),
  ('linkedin_url',        'LinkedIn',                'url',          '[]', 220, NULL),
  ('website',             'Website',                 'url',          '[]', 230, NULL),
  ('tags',                'Tags',                    'multi_select', '["VIP","Eilig","Rückrufer","Alt-Kunde","Empfehlung"]', 240, NULL)
) AS x(field_key, label, field_type, options, position, description)
ON CONFLICT (organization_id, entity, field_key) DO NOTHING;