
-- 1. EMAIL TEMPLATES
CREATE TABLE IF NOT EXISTS public.email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  subject_template text NOT NULL,
  body_template text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name)
);
CREATE INDEX IF NOT EXISTS idx_email_templates_org ON public.email_templates(organization_id);
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "email_templates_select" ON public.email_templates
  FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "email_templates_write" ON public.email_templates
  FOR ALL USING (public.is_org_member(organization_id) AND (public.has_permission('manage_organization', organization_id) OR public.has_permission('all', organization_id)))
  WITH CHECK (public.is_org_member(organization_id) AND (public.has_permission('manage_organization', organization_id) OR public.has_permission('all', organization_id)));
CREATE TRIGGER trg_email_templates_updated BEFORE UPDATE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. USER VIDEO INTEGRATIONS
CREATE TABLE IF NOT EXISTS public.user_video_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google_meet','zoom','microsoft_teams','manual')),
  account_email text,
  manual_meeting_url text,
  access_token_encrypted text,
  refresh_token_encrypted text,
  token_expires_at timestamptz,
  scopes text[],
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','revoked','error','disconnected')),
  is_default boolean NOT NULL DEFAULT false,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);
CREATE INDEX IF NOT EXISTS idx_uvi_org ON public.user_video_integrations(organization_id);
CREATE INDEX IF NOT EXISTS idx_uvi_user ON public.user_video_integrations(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_uvi_default_per_user
  ON public.user_video_integrations(user_id) WHERE is_default = true;

ALTER TABLE public.user_video_integrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "uvi_owner_select" ON public.user_video_integrations
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "uvi_owner_write" ON public.user_video_integrations
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "uvi_admin_select_meta" ON public.user_video_integrations
  FOR SELECT USING (
    public.is_org_member(organization_id)
    AND (public.has_permission('manage_users', organization_id) OR public.has_permission('all', organization_id))
  );
CREATE TRIGGER trg_uvi_updated BEFORE UPDATE ON public.user_video_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.uvi_enforce_single_default()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.is_default THEN
    UPDATE public.user_video_integrations
       SET is_default = false
     WHERE user_id = NEW.user_id AND id <> NEW.id AND is_default = true;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_uvi_single_default
  AFTER INSERT OR UPDATE OF is_default ON public.user_video_integrations
  FOR EACH ROW WHEN (NEW.is_default = true)
  EXECUTE FUNCTION public.uvi_enforce_single_default();

CREATE OR REPLACE VIEW public.user_video_integrations_admin AS
SELECT id, user_id, organization_id, provider, account_email,
       status, is_default, last_checked_at, last_error,
       (manual_meeting_url IS NOT NULL) AS has_manual_url,
       (access_token_encrypted IS NOT NULL) AS has_access_token,
       token_expires_at, scopes, created_at, updated_at
FROM public.user_video_integrations;

-- 3. VIDEO MEETINGS
CREATE TABLE IF NOT EXISTS public.video_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  deal_id uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('google_meet','zoom','microsoft_teams','manual')),
  external_meeting_id text,
  meeting_url text NOT NULL,
  topic text,
  start_time timestamptz,
  end_time timestamptz,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','sent','scheduled','cancelled','failed')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vm_org ON public.video_meetings(organization_id);
CREATE INDEX IF NOT EXISTS idx_vm_deal ON public.video_meetings(deal_id);
CREATE INDEX IF NOT EXISTS idx_vm_user ON public.video_meetings(user_id);
ALTER TABLE public.video_meetings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vm_select" ON public.video_meetings FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "vm_insert" ON public.video_meetings FOR INSERT WITH CHECK (public.is_org_member(organization_id));
CREATE POLICY "vm_update" ON public.video_meetings FOR UPDATE USING (public.is_org_member(organization_id) AND (user_id = auth.uid() OR public.has_permission('manage_users', organization_id)));
CREATE TRIGGER trg_vm_updated BEFORE UPDATE ON public.video_meetings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. PIPELINE PHASE AUTOMATIONS
CREATE TABLE IF NOT EXISTS public.pipeline_phase_automations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  stage_id uuid NOT NULL REFERENCES public.pipeline_stages(id) ON DELETE CASCADE,
  name text,
  is_active boolean NOT NULL DEFAULT true,
  trigger_type text NOT NULL DEFAULT 'on_enter_phase'
    CHECK (trigger_type IN ('on_enter_phase','stale_in_phase')),
  delay_days integer,
  repeat_enabled boolean NOT NULL DEFAULT false,
  repeat_every_days integer,
  max_repeats integer,
  only_business_days boolean NOT NULL DEFAULT true,
  execution_time time DEFAULT '09:00',
  skip_if_recent_contact_days integer,
  skip_if_open_task_exists boolean NOT NULL DEFAULT true,
  skip_if_do_not_contact boolean NOT NULL DEFAULT true,
  email_action text NOT NULL DEFAULT 'none' CHECK (email_action IN ('none','send','draft')),
  email_template_id uuid REFERENCES public.email_templates(id) ON DELETE SET NULL,
  video_action text NOT NULL DEFAULT 'none' CHECK (video_action IN ('none','auto_create','manual_required')),
  video_provider_preference text NOT NULL DEFAULT 'owner_default'
    CHECK (video_provider_preference IN ('owner_default','google_meet','zoom','manual')),
  whatsapp_action text NOT NULL DEFAULT 'none' CHECK (whatsapp_action IN ('none','draft','send')),
  whatsapp_template_id uuid,
  create_calendar_event boolean NOT NULL DEFAULT false,
  calendar_event_duration_minutes integer DEFAULT 30,
  calendar_event_title_template text,
  create_task boolean NOT NULL DEFAULT false,
  task_title_template text,
  task_due_in_days integer,
  notify_owner boolean NOT NULL DEFAULT false,
  escalation_target_role text,
  webhook_event text,
  write_timeline_entry boolean NOT NULL DEFAULT true,
  allow_repeat boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ppa_org ON public.pipeline_phase_automations(organization_id);
CREATE INDEX IF NOT EXISTS idx_ppa_stage ON public.pipeline_phase_automations(stage_id);
CREATE INDEX IF NOT EXISTS idx_ppa_active ON public.pipeline_phase_automations(stage_id, trigger_type) WHERE is_active = true;
ALTER TABLE public.pipeline_phase_automations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ppa_select" ON public.pipeline_phase_automations FOR SELECT USING (public.is_org_member(organization_id));
CREATE POLICY "ppa_write" ON public.pipeline_phase_automations FOR ALL USING (
  public.is_org_member(organization_id)
  AND (public.has_permission('manage_organization', organization_id) OR public.has_permission('all', organization_id))
) WITH CHECK (
  public.is_org_member(organization_id)
  AND (public.has_permission('manage_organization', organization_id) OR public.has_permission('all', organization_id))
);
CREATE TRIGGER trg_ppa_updated BEFORE UPDATE ON public.pipeline_phase_automations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. AUTOMATION EXECUTIONS
CREATE TABLE IF NOT EXISTS public.automation_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  automation_id uuid NOT NULL REFERENCES public.pipeline_phase_automations(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  stage_id uuid REFERENCES public.pipeline_stages(id) ON DELETE SET NULL,
  triggered_by uuid,
  trigger_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','running','completed','partial_success','failed','skipped')),
  email_status text,
  video_status text,
  task_status text,
  whatsapp_status text,
  timeline_status text,
  webhook_status text,
  error_message text,
  details jsonb,
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ae_org ON public.automation_executions(organization_id);
CREATE INDEX IF NOT EXISTS idx_ae_deal ON public.automation_executions(deal_id, automation_id);
CREATE INDEX IF NOT EXISTS idx_ae_automation ON public.automation_executions(automation_id, created_at DESC);
ALTER TABLE public.automation_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ae_select" ON public.automation_executions FOR SELECT USING (public.is_org_member(organization_id));
CREATE TRIGGER trg_ae_updated BEFORE UPDATE ON public.automation_executions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. AUTOMATION TIMELINE EVENTS
CREATE TABLE IF NOT EXISTS public.automation_timeline_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  automation_id uuid REFERENCES public.pipeline_phase_automations(id) ON DELETE SET NULL,
  execution_id uuid REFERENCES public.automation_executions(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  title text NOT NULL,
  description text,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info','success','warning','error','skipped')),
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ate_deal ON public.automation_timeline_events(deal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ate_org ON public.automation_timeline_events(organization_id);
ALTER TABLE public.automation_timeline_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ate_select" ON public.automation_timeline_events FOR SELECT USING (public.is_org_member(organization_id));

-- 7. SCHEDULED AUTOMATION JOBS
CREATE TABLE IF NOT EXISTS public.scheduled_automation_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  automation_id uuid NOT NULL REFERENCES public.pipeline_phase_automations(id) ON DELETE CASCADE,
  deal_id uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  stage_id uuid NOT NULL REFERENCES public.pipeline_stages(id) ON DELETE CASCADE,
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','running','completed','skipped','failed','cancelled')),
  repeat_number integer NOT NULL DEFAULT 0,
  last_checked_at timestamptz,
  executed_at timestamptz,
  skipped_reason text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (automation_id, deal_id, repeat_number)
);
CREATE INDEX IF NOT EXISTS idx_saj_due ON public.scheduled_automation_jobs(due_at) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS idx_saj_deal ON public.scheduled_automation_jobs(deal_id);
CREATE INDEX IF NOT EXISTS idx_saj_org ON public.scheduled_automation_jobs(organization_id);
ALTER TABLE public.scheduled_automation_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "saj_select" ON public.scheduled_automation_jobs FOR SELECT USING (public.is_org_member(organization_id));
CREATE TRIGGER trg_saj_updated BEFORE UPDATE ON public.scheduled_automation_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Trigger: stage change cancels old scheduled jobs
CREATE OR REPLACE FUNCTION public.deal_stage_change_cleanup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.stage_id IS DISTINCT FROM OLD.stage_id AND OLD.stage_id IS NOT NULL THEN
    UPDATE public.scheduled_automation_jobs
       SET status = 'cancelled', skipped_reason = 'phase_left', updated_at = now()
     WHERE deal_id = NEW.id AND stage_id = OLD.stage_id AND status = 'scheduled';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_deal_stage_change_cleanup ON public.deals;
CREATE TRIGGER trg_deal_stage_change_cleanup
  AFTER UPDATE OF stage_id ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deal_stage_change_cleanup();

-- 9. APP_VERSION + CHANGELOG
INSERT INTO public.app_versions (version, summary) VALUES
  ('0.422', 'Phasen-Automationen, Video-Dienste (manueller Fallback) und E-Mail-Vorlagen.')
ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM public.app_versions v,
  (VALUES
    ('Phasen-Automationen', 'Pro Pipeline-Phase lassen sich Automationen einrichten: E-Mail, Videocall-Link, Aufgabe, Webhook und Timeline-Eintrag bei Phasenwechsel.', 1),
    ('Video-Dienste', 'User können einen Standard-Videodienst hinterlegen (manueller Link sofort verfügbar; Zoom & Google Meet via OAuth folgen in Schritt B).', 2),
    ('E-Mail-Vorlagen', 'Wiederverwendbare E-Mail-Vorlagen mit Variablen wie {{lead.name}} und {{video.meeting_url}}.', 3)
  ) AS t(title, description, pos)
WHERE v.version = '0.422'
  AND NOT EXISTS (SELECT 1 FROM public.changelog_entries c WHERE c.version_id = v.id AND c.title = t.title);
