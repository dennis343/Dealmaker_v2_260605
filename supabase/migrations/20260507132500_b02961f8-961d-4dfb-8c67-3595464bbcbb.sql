
-- ============================================================
-- VERBRACKEN LEAD & CASE CONTROL CENTER - Phase 1+2 + Stubs
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============= ENUMS =============
CREATE TYPE public.member_status AS ENUM ('active','invited','disabled');
CREATE TYPE public.lead_source_type AS ENUM ('website_form','calendly','api_push','google_ads','meta_ads','manual','csv_import','other');
CREATE TYPE public.deal_status AS ENUM ('open','won','lost','disqualified','archived');
CREATE TYPE public.score_label AS ENUM ('cold','warm','hot','critical');
CREATE TYPE public.urgency_level AS ENUM ('low','medium','high','critical');
CREATE TYPE public.task_status AS ENUM ('open','done','overdue','canceled');
CREATE TYPE public.task_priority AS ENUM ('low','medium','high','critical');
CREATE TYPE public.task_type AS ENUM ('call','follow_up','email','review','admin','other');
CREATE TYPE public.note_visibility AS ENUM ('normal','sensitive','admin_only');
CREATE TYPE public.call_type AS ENUM ('opening','setting','closing');
CREATE TYPE public.module_health AS ENUM ('healthy','warning','critical','unknown','disabled');
CREATE TYPE public.api_direction AS ENUM ('inbound','outbound');
CREATE TYPE public.webhook_status AS ENUM ('pending','success','failed','retrying');
CREATE TYPE public.calendly_match_status AS ENUM ('matched','unmatched','duplicate','error');

-- ============= ORGANIZATIONS =============
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  logo_url text,
  primary_color text DEFAULT '#0F2A47',
  secondary_color text DEFAULT '#B91C1C',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============= PROFILES =============
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  avatar_url text,
  phone text,
  job_title text,
  department text,
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============= ROLES =============
CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_system_role boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name)
);

-- ============= ORG MEMBERS =============
CREATE TABLE public.organization_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  role_id uuid REFERENCES public.roles(id),
  status public.member_status NOT NULL DEFAULT 'invited',
  invited_by uuid,
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, email)
);
CREATE INDEX idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX idx_org_members_email ON public.organization_members(lower(email));

-- ============= SECURITY DEFINER HELPERS =============
CREATE OR REPLACE FUNCTION public.current_org_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT organization_id FROM public.organization_members
  WHERE user_id = auth.uid() AND status = 'active' LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(_org_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE user_id = auth.uid() AND organization_id = _org_id AND status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION public.has_permission(_perm text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = auth.uid()
      AND m.status = 'active'
      AND (r.permissions ? _perm OR r.permissions ? 'all' OR r.name = 'Super Admin')
  )
$$;

CREATE OR REPLACE FUNCTION public.normalize_email(_e text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(trim(_e))
$$;

CREATE OR REPLACE FUNCTION public.normalize_phone(_p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(coalesce(_p,''), '[^0-9+]', '', 'g')
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

-- ============= LEAD SOURCES =============
CREATE TABLE public.lead_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  type public.lead_source_type NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  default_pipeline_id uuid,
  default_stage_id uuid,
  default_assignee_id uuid,
  scoring_profile_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_lead_sources_org ON public.lead_sources(organization_id);

-- ============= CONTACTS =============
CREATE TABLE public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  first_name text,
  last_name text,
  full_name text GENERATED ALWAYS AS (trim(coalesce(first_name,'') || ' ' || coalesce(last_name,''))) STORED,
  email text,
  email_normalized text GENERATED ALWAYS AS (lower(trim(email))) STORED,
  phone text,
  normalized_phone text,
  age integer,
  age_type text,
  country text,
  city text,
  ip_address inet,
  consent_status text,
  consent_text text,
  consent_timestamp timestamptz,
  source_id uuid REFERENCES public.lead_sources(id),
  first_referrer text,
  first_landing_page text,
  first_utm_source text,
  first_utm_medium text,
  first_utm_campaign text,
  first_utm_content text,
  first_utm_term text,
  first_gclid text,
  first_fbclid text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX idx_contacts_org ON public.contacts(organization_id);
CREATE INDEX idx_contacts_email ON public.contacts(email_normalized);
CREATE INDEX idx_contacts_phone ON public.contacts(normalized_phone);
CREATE INDEX idx_contacts_name_trgm ON public.contacts USING gin (full_name gin_trgm_ops);
CREATE INDEX idx_contacts_fts ON public.contacts USING gin (to_tsvector('simple', coalesce(full_name,'') || ' ' || coalesce(email,'') || ' ' || coalesce(phone,'') || ' ' || coalesce(city,'') || ' ' || coalesce(country,'')));

CREATE OR REPLACE FUNCTION public.contacts_normalize_phone()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.normalized_phone := public.normalize_phone(NEW.phone);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contacts_norm BEFORE INSERT OR UPDATE OF phone ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.contacts_normalize_phone();
CREATE TRIGGER trg_contacts_updated BEFORE UPDATE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============= PIPELINES =============
CREATE TABLE public.pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pipeline_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  pipeline_id uuid NOT NULL REFERENCES public.pipelines(id) ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL,
  color text,
  is_won_stage boolean NOT NULL DEFAULT false,
  is_lost_stage boolean NOT NULL DEFAULT false,
  is_default_stage boolean NOT NULL DEFAULT false,
  required_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  auto_task_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_stages_pipeline ON public.pipeline_stages(pipeline_id, position);

-- ============= DEALS / CASES =============
CREATE TABLE public.deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  title text,
  status public.deal_status NOT NULL DEFAULT 'open',
  pipeline_id uuid REFERENCES public.pipelines(id),
  stage_id uuid REFERENCES public.pipeline_stages(id),
  assigned_setter_id uuid REFERENCES public.profiles(id),
  assigned_closer_id uuid REFERENCES public.profiles(id),
  owner_id uuid REFERENCES public.profiles(id),
  lead_source_id uuid REFERENCES public.lead_sources(id),
  occasion text DEFAULT 'schnelle Restschuldbefreiung',
  debt_amount numeric,
  debt_country text,
  free_text text,
  case_summary text,
  urgency_level public.urgency_level DEFAULT 'medium',
  lead_score integer NOT NULL DEFAULT 0,
  lead_score_label public.score_label DEFAULT 'cold',
  lead_score_updated_at timestamptz,
  score_explanation jsonb,
  next_action_at timestamptz,
  last_contact_attempt_at timestamptz,
  last_successful_contact_at timestamptz,
  calendly_event_id uuid,
  calendly_event_start timestamptz,
  calendly_event_status text,
  no_show_count integer NOT NULL DEFAULT 0,
  call_attempt_count integer NOT NULL DEFAULT 0,
  reached_count integer NOT NULL DEFAULT 0,
  appointment_count integer NOT NULL DEFAULT 0,
  won_at timestamptz,
  lost_at timestamptz,
  lost_reason text,
  disqualified_reason text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX idx_deals_org ON public.deals(organization_id);
CREATE INDEX idx_deals_contact ON public.deals(contact_id);
CREATE INDEX idx_deals_stage ON public.deals(stage_id);
CREATE INDEX idx_deals_status ON public.deals(status);
CREATE INDEX idx_deals_setter ON public.deals(assigned_setter_id);
CREATE INDEX idx_deals_closer ON public.deals(assigned_closer_id);
CREATE INDEX idx_deals_score ON public.deals(lead_score DESC);
CREATE INDEX idx_deals_next_action ON public.deals(next_action_at);
CREATE INDEX idx_deals_created ON public.deals(created_at DESC);
CREATE INDEX idx_deals_fts ON public.deals USING gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(free_text,'') || ' ' || coalesce(case_summary,'') || ' ' || coalesce(debt_country,'')));

CREATE TRIGGER trg_deals_updated BEFORE UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============= CALL ACTIVITIES =============
CREATE TABLE public.call_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  case_id uuid REFERENCES public.deals(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id),
  call_type public.call_type NOT NULL DEFAULT 'opening',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  duration_seconds integer,
  was_reached boolean,
  gatekeeper_reached boolean,
  relevant_person_reached boolean,
  interest_expressed boolean,
  appointment_scheduled boolean,
  callback_requested boolean,
  wrong_number boolean,
  not_responsible boolean,
  no_interest boolean,
  disqualified boolean,
  result_label text,
  note text,
  next_action_at timestamptz,
  calendly_event_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_calls_case ON public.call_activities(case_id);
CREATE INDEX idx_calls_user ON public.call_activities(user_id);
CREATE INDEX idx_calls_started ON public.call_activities(started_at DESC);

-- ============= TASKS =============
CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  case_id uuid REFERENCES public.deals(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  assigned_to uuid REFERENCES public.profiles(id),
  created_by uuid REFERENCES public.profiles(id),
  title text NOT NULL,
  description text,
  due_at timestamptz,
  status public.task_status NOT NULL DEFAULT 'open',
  priority public.task_priority NOT NULL DEFAULT 'medium',
  type public.task_type NOT NULL DEFAULT 'follow_up',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX idx_tasks_assigned ON public.tasks(assigned_to, status);
CREATE INDEX idx_tasks_case ON public.tasks(case_id);
CREATE INDEX idx_tasks_due ON public.tasks(due_at);
CREATE TRIGGER trg_tasks_updated BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============= NOTES =============
CREATE TABLE public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  case_id uuid REFERENCES public.deals(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id),
  note_text text NOT NULL,
  visibility public.note_visibility NOT NULL DEFAULT 'normal',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX idx_notes_case ON public.notes(case_id);
CREATE INDEX idx_notes_fts ON public.notes USING gin (to_tsvector('simple', coalesce(note_text,'')));

-- ============= CALENDLY EVENTS (stub-ready) =============
CREATE TABLE public.calendly_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  calendly_event_uri text,
  invitee_uri text,
  case_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  event_name text,
  invitee_name text,
  invitee_email text,
  start_time timestamptz,
  end_time timestamptz,
  status text,
  raw_payload jsonb,
  matched_status public.calendly_match_status DEFAULT 'unmatched',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============= API CLIENTS / REQUESTS =============
CREATE TABLE public.api_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  api_key_hash text NOT NULL,
  api_key_prefix text,
  scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  allowed_ips jsonb,
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz,
  created_by uuid,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.api_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  api_client_id uuid REFERENCES public.api_clients(id),
  direction public.api_direction NOT NULL,
  endpoint text,
  method text,
  status_code integer,
  request_headers_sanitized jsonb,
  request_payload_sanitized jsonb,
  response_payload_sanitized jsonb,
  source_ip inet,
  duration_ms integer,
  success boolean,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_api_requests_created ON public.api_requests(created_at DESC);

-- ============= WEBHOOKS =============
CREATE TABLE public.webhook_endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  target_url text NOT NULL,
  secret_hash text,
  subscribed_events jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  retry_policy jsonb DEFAULT '{"max_attempts":5,"backoff":"exponential"}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  webhook_endpoint_id uuid REFERENCES public.webhook_endpoints(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  payload jsonb,
  status public.webhook_status NOT NULL DEFAULT 'pending',
  attempt_count integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  next_retry_at timestamptz,
  response_status integer,
  response_body_sanitized text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============= SCORING =============
CREATE TABLE public.scoring_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.scoring_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  scoring_profile_id uuid NOT NULL REFERENCES public.scoring_profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  field_name text,
  operator text,
  value jsonb,
  points integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.score_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  case_id uuid REFERENCES public.deals(id) ON DELETE CASCADE,
  scoring_rule_id uuid REFERENCES public.scoring_rules(id),
  points_delta integer NOT NULL,
  reason text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============= MARKETING ATTRIBUTION =============
CREATE TABLE public.marketing_attribution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  case_id uuid REFERENCES public.deals(id) ON DELETE CASCADE,
  referrer text, landing_page text,
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  gclid text, fbclid text, msclkid text,
  campaign_id text, adset_id text, ad_id text,
  raw_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============= MONITORING =============
CREATE TABLE public.system_health_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_name text NOT NULL,
  status public.module_health NOT NULL,
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  details jsonb,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.module_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_key text NOT NULL,
  module_name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  status public.module_health NOT NULL DEFAULT 'unknown',
  last_event_at timestamptz,
  last_error_at timestamptz,
  last_error_message text,
  config jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, module_key)
);

-- ============= AUDIT LOGS =============
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  old_values jsonb,
  new_values jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_org_created ON public.audit_logs(organization_id, created_at DESC);
CREATE INDEX idx_audit_entity ON public.audit_logs(entity_type, entity_id);

-- ============= SETTINGS =============
CREATE TABLE public.settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, key)
);

-- ============= ENABLE RLS ON ALL TABLES =============
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- ============= RLS POLICIES =============
-- ORGANIZATIONS
CREATE POLICY org_select ON public.organizations FOR SELECT
  USING (public.is_org_member(id));
CREATE POLICY org_update ON public.organizations FOR UPDATE
  USING (public.is_org_member(id) AND public.has_permission('manage_system_settings'));

-- PROFILES: own + same-org members
CREATE POLICY profiles_select_self ON public.profiles FOR SELECT
  USING (id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.organization_members m1, public.organization_members m2
    WHERE m1.user_id = auth.uid() AND m2.user_id = profiles.id
      AND m1.organization_id = m2.organization_id AND m1.status='active'
  ));
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE
  USING (id = auth.uid());
CREATE POLICY profiles_insert_self ON public.profiles FOR INSERT
  WITH CHECK (id = auth.uid());

-- ROLES
CREATE POLICY roles_select ON public.roles FOR SELECT
  USING (organization_id IS NULL OR public.is_org_member(organization_id));
CREATE POLICY roles_manage ON public.roles FOR ALL
  USING (public.has_permission('manage_users') AND public.is_org_member(organization_id))
  WITH CHECK (public.has_permission('manage_users') AND public.is_org_member(organization_id));

-- ORG MEMBERS
CREATE POLICY members_select ON public.organization_members FOR SELECT
  USING (user_id = auth.uid() OR public.is_org_member(organization_id));
CREATE POLICY members_manage ON public.organization_members FOR ALL
  USING (public.has_permission('manage_users') AND public.is_org_member(organization_id))
  WITH CHECK (public.has_permission('manage_users') AND public.is_org_member(organization_id));

-- Generic helper macro for org-scoped CRUD
-- LEAD SOURCES
CREATE POLICY lsrc_select ON public.lead_sources FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY lsrc_manage ON public.lead_sources FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings'))
  WITH CHECK (public.is_org_member(organization_id));

-- CONTACTS
CREATE POLICY contacts_select ON public.contacts FOR SELECT
  USING (public.is_org_member(organization_id) AND deleted_at IS NULL);
CREATE POLICY contacts_insert ON public.contacts FOR INSERT
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('create_leads'));
CREATE POLICY contacts_update ON public.contacts FOR UPDATE
  USING (public.is_org_member(organization_id) AND public.has_permission('edit_leads'));
CREATE POLICY contacts_delete ON public.contacts FOR DELETE
  USING (public.is_org_member(organization_id) AND public.has_permission('delete_leads'));

-- PIPELINES
CREATE POLICY pipelines_select ON public.pipelines FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY pipelines_manage ON public.pipelines FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_pipeline'))
  WITH CHECK (public.is_org_member(organization_id));

CREATE POLICY stages_select ON public.pipeline_stages FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY stages_manage ON public.pipeline_stages FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_pipeline'))
  WITH CHECK (public.is_org_member(organization_id));

-- DEALS
CREATE POLICY deals_select ON public.deals FOR SELECT
  USING (public.is_org_member(organization_id) AND deleted_at IS NULL);
CREATE POLICY deals_insert ON public.deals FOR INSERT
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('create_leads'));
CREATE POLICY deals_update ON public.deals FOR UPDATE
  USING (public.is_org_member(organization_id) AND public.has_permission('edit_leads'));
CREATE POLICY deals_delete ON public.deals FOR DELETE
  USING (public.is_org_member(organization_id) AND public.has_permission('delete_leads'));

-- CALLS
CREATE POLICY calls_select ON public.call_activities FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY calls_manage ON public.call_activities FOR ALL
  USING (public.is_org_member(organization_id))
  WITH CHECK (public.is_org_member(organization_id));

-- TASKS
CREATE POLICY tasks_select ON public.tasks FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY tasks_manage ON public.tasks FOR ALL
  USING (public.is_org_member(organization_id))
  WITH CHECK (public.is_org_member(organization_id));

-- NOTES (sensitive visibility)
CREATE POLICY notes_select ON public.notes FOR SELECT
  USING (public.is_org_member(organization_id) AND deleted_at IS NULL AND (
    visibility = 'normal'
    OR (visibility = 'sensitive' AND public.has_permission('view_sensitive_fields'))
    OR (visibility = 'admin_only' AND public.has_permission('manage_system_settings'))
  ));
CREATE POLICY notes_manage ON public.notes FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('create_notes'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('create_notes'));

-- CALENDLY EVENTS
CREATE POLICY cal_select ON public.calendly_events FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY cal_manage ON public.calendly_events FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings'))
  WITH CHECK (public.is_org_member(organization_id));

-- API CLIENTS
CREATE POLICY apic_select ON public.api_clients FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_api'));
CREATE POLICY apic_manage ON public.api_clients FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_api'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_api'));

CREATE POLICY apir_select ON public.api_requests FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_api'));

-- WEBHOOKS
CREATE POLICY whe_select ON public.webhook_endpoints FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_webhooks'));
CREATE POLICY whe_manage ON public.webhook_endpoints FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_webhooks'))
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_webhooks'));
CREATE POLICY whd_select ON public.webhook_deliveries FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_webhooks'));

-- SCORING
CREATE POLICY sp_select ON public.scoring_profiles FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY sp_manage ON public.scoring_profiles FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_scoring'))
  WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY sr_select ON public.scoring_rules FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY sr_manage ON public.scoring_rules FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_scoring'))
  WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY se_select ON public.score_events FOR SELECT USING (public.is_org_member(organization_id));

-- ATTRIBUTION
CREATE POLICY ma_select ON public.marketing_attribution FOR SELECT USING (public.is_org_member(organization_id));

-- MONITORING
CREATE POLICY shc_select ON public.system_health_checks FOR SELECT
  USING (organization_id IS NULL OR public.is_org_member(organization_id));
CREATE POLICY ms_select ON public.module_status FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY ms_manage ON public.module_status FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings'))
  WITH CHECK (public.is_org_member(organization_id));

-- AUDIT LOGS
CREATE POLICY audit_select ON public.audit_logs FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('view_audit_logs'));

-- SETTINGS
CREATE POLICY set_select ON public.settings FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY set_manage ON public.settings FOR ALL
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings'))
  WITH CHECK (public.is_org_member(organization_id));

-- ============= AUDIT TRIGGER =============
CREATE OR REPLACE FUNCTION public.audit_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org uuid;
BEGIN
  _org := COALESCE((NEW).organization_id, (OLD).organization_id);
  INSERT INTO public.audit_logs(organization_id, actor_user_id, action, entity_type, entity_id, old_values, new_values)
  VALUES (
    _org, auth.uid(), TG_OP, TG_TABLE_NAME,
    COALESCE((NEW).id, (OLD).id),
    CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN to_jsonb(NEW) END
  );
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER trg_audit_roles AFTER INSERT OR UPDATE OR DELETE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.audit_change();
CREATE TRIGGER trg_audit_members AFTER INSERT OR UPDATE OR DELETE ON public.organization_members FOR EACH ROW EXECUTE FUNCTION public.audit_change();
CREATE TRIGGER trg_audit_apic AFTER INSERT OR UPDATE OR DELETE ON public.api_clients FOR EACH ROW EXECUTE FUNCTION public.audit_change();
CREATE TRIGGER trg_audit_pipelines AFTER INSERT OR UPDATE OR DELETE ON public.pipelines FOR EACH ROW EXECUTE FUNCTION public.audit_change();
CREATE TRIGGER trg_audit_stages AFTER INSERT OR UPDATE OR DELETE ON public.pipeline_stages FOR EACH ROW EXECUTE FUNCTION public.audit_change();

-- ============= PROFILE BOOTSTRAP TRIGGER =============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _org_id uuid;
  _admin_role uuid;
  _existing_member uuid;
BEGIN
  -- Create profile
  INSERT INTO public.profiles(id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;

  -- Bootstrap Super Admin: dennis@eskalator.ag
  IF lower(NEW.email) = 'dennis@eskalator.ag' THEN
    SELECT id INTO _org_id FROM public.organizations WHERE slug='verbracken' LIMIT 1;
    SELECT id INTO _admin_role FROM public.roles WHERE organization_id=_org_id AND name='Super Admin' LIMIT 1;
    INSERT INTO public.organization_members(organization_id, user_id, email, role_id, status, joined_at)
    VALUES (_org_id, NEW.id, NEW.email, _admin_role, 'active', now())
    ON CONFLICT (organization_id, email) DO UPDATE
      SET user_id = NEW.id, status='active', joined_at = now(), role_id = _admin_role;
  ELSE
    -- Allowlist: link if already invited; else mark profile inactive
    SELECT id INTO _existing_member FROM public.organization_members
      WHERE lower(email) = lower(NEW.email) AND user_id IS NULL LIMIT 1;
    IF _existing_member IS NOT NULL THEN
      UPDATE public.organization_members
        SET user_id = NEW.id, status='active', joined_at = now()
        WHERE id = _existing_member;
    ELSE
      UPDATE public.profiles SET is_active = false WHERE id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============= SEED DATA =============
INSERT INTO public.organizations(id, name, slug, primary_color, secondary_color)
VALUES (gen_random_uuid(), 'Kanzlei Verbracken & Partner', 'verbracken', '#0F2A47', '#B91C1C');

-- Roles seeded for the org
DO $$
DECLARE _org uuid;
BEGIN
  SELECT id INTO _org FROM public.organizations WHERE slug='verbracken';

  INSERT INTO public.roles(organization_id, name, description, permissions, is_system_role) VALUES
    (_org,'Super Admin','Voller Zugriff auf alle Funktionen','["all"]'::jsonb, true),
    (_org,'Admin','Administrative Aufgaben',
      '["view_dashboard","view_all_leads","create_leads","edit_leads","delete_leads","export_leads","view_sensitive_fields","view_ip_address","view_debt_amount","view_notes","create_notes","edit_notes","manage_pipeline","manage_scoring","manage_api","manage_webhooks","manage_users","view_audit_logs","manage_system_settings"]'::jsonb, true),
    (_org,'Sales Manager','Steuert Sales Team',
      '["view_dashboard","view_all_leads","create_leads","edit_leads","export_leads","view_sensitive_fields","view_debt_amount","view_notes","create_notes","edit_notes","manage_pipeline","manage_scoring","view_audit_logs"]'::jsonb, true),
    (_org,'Client Relations','Closer / Mandatsbetreuung',
      '["view_dashboard","view_all_leads","create_leads","edit_leads","view_sensitive_fields","view_debt_amount","view_notes","create_notes","edit_notes"]'::jsonb, true),
    (_org,'Setter','Setzt Termine',
      '["view_dashboard","view_own_leads","create_leads","edit_leads","view_notes","create_notes"]'::jsonb, true),
    (_org,'Closer','Schließt Mandate ab',
      '["view_dashboard","view_all_leads","edit_leads","view_sensitive_fields","view_debt_amount","view_notes","create_notes","edit_notes"]'::jsonb, true),
    (_org,'Backoffice','Verwaltung',
      '["view_dashboard","view_all_leads","edit_leads","view_notes","create_notes"]'::jsonb, true),
    (_org,'Viewer','Nur lesen',
      '["view_dashboard","view_all_leads","view_notes"]'::jsonb, true),
    (_org,'Compliance Viewer','Compliance / Datenschutz',
      '["view_dashboard","view_all_leads","view_sensitive_fields","view_ip_address","view_debt_amount","view_notes","view_audit_logs"]'::jsonb, true);

  -- Pre-allowlist Start-Admin (so trigger picks it up on first login)
  INSERT INTO public.organization_members(organization_id, email, role_id, status)
  VALUES (_org, 'dennis@eskalator.ag', (SELECT id FROM public.roles WHERE organization_id=_org AND name='Super Admin'), 'invited')
  ON CONFLICT DO NOTHING;

  -- Default pipeline + 11 stages
  INSERT INTO public.pipelines(id, organization_id, name, is_default)
  VALUES (gen_random_uuid(), _org, 'Standard-Pipeline Restschuldbefreiung', true);

  INSERT INTO public.pipeline_stages(organization_id, pipeline_id, name, position, color, is_won_stage, is_lost_stage, is_default_stage, required_fields)
  SELECT _org, p.id, s.name, s.pos, s.color, s.won, s.lost, s.def, s.req::jsonb FROM public.pipelines p,
  (VALUES
    ('NEU', 1, '#94A3B8', false, false, true, '[]'),
    ('Noch unqualifiziert', 2, '#94A3B8', false, false, false, '[]'),
    ('Erstkontakt versucht', 3, '#3B82F6', false, false, false, '[]'),
    ('Erreicht / Bedarf erkannt', 4, '#0EA5E9', false, false, false, '[]'),
    ('Erstberatung / IB-Analyse terminiert', 5, '#0F2A47', false, false, false, '[]'),
    ('Erstberatung stattgefunden → Follow-up nötig', 6, '#0F2A47', false, false, false, '[]'),
    ('GOLD: Qualifiziert', 7, '#D4A017', false, false, false, '["debt_amount","debt_country"]'),
    ('Mandatsentscheidung / Closing terminiert', 8, '#B91C1C', false, false, false, '[]'),
    ('Gewonnen → Fallbearbeitung', 9, '#16A34A', true, false, false, '[]'),
    ('Nicht geeignet / verloren', 10, '#6B7280', false, true, false, '[]'),
    ('Später nachfassen', 11, '#A16207', false, false, false, '[]')
  ) AS s(name, pos, color, won, lost, def, req)
  WHERE p.organization_id = _org AND p.is_default = true;

  -- Lead sources
  INSERT INTO public.lead_sources(organization_id, name, type) VALUES
    (_org,'Website-Kontaktformular','website_form'),
    (_org,'Calendly: IB-Analyse Erstberatung','calendly'),
    (_org,'Anlassdienst Inbound API','api_push'),
    (_org,'Google Ads','google_ads'),
    (_org,'Meta Ads','meta_ads'),
    (_org,'Manuelle Anlage','manual');

  -- Module status seeds
  INSERT INTO public.module_status(organization_id, module_key, module_name, enabled, status) VALUES
    (_org,'auth','Auth / Login', true, 'healthy'),
    (_org,'database','Datenbank', true, 'healthy'),
    (_org,'rls','RLS-Policies', true, 'healthy'),
    (_org,'audit','Audit-Logging', true, 'healthy'),
    (_org,'pipeline','Pipeline & Cases', true, 'healthy'),
    (_org,'tasks','Aufgaben', true, 'healthy'),
    (_org,'search','Globale Suche', true, 'healthy'),
    (_org,'calls','Call-Dialog', true, 'warning'),
    (_org,'sales_controlling','Sales-Controlling', true, 'warning'),
    (_org,'lead_scoring','Lead Scoring', false, 'disabled'),
    (_org,'calendly','Calendly Integration', false, 'disabled'),
    (_org,'inbound_api','Anlassdienst Inbound API', false, 'disabled'),
    (_org,'outbound_webhooks','Outbound Webhooks', false, 'disabled'),
    (_org,'gdpr','DSGVO Export/Anonymisierung', false, 'disabled');
END $$;
