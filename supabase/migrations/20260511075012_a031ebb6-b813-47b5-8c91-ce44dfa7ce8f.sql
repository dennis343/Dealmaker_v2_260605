
-- Performance: missing FK indexes
CREATE INDEX IF NOT EXISTS idx_deals_owner ON public.deals(owner_id);
CREATE INDEX IF NOT EXISTS idx_deals_pipeline ON public.deals(pipeline_id);
CREATE INDEX IF NOT EXISTS idx_deals_lead_source ON public.deals(lead_source_id);
CREATE INDEX IF NOT EXISTS idx_contacts_source ON public.contacts(source_id);
CREATE INDEX IF NOT EXISTS idx_pipelines_org ON public.pipelines(organization_id);
CREATE INDEX IF NOT EXISTS idx_pipeline_stages_org ON public.pipeline_stages(organization_id);
CREATE INDEX IF NOT EXISTS idx_tasks_contact ON public.tasks(contact_id);
CREATE INDEX IF NOT EXISTS idx_tasks_org ON public.tasks(organization_id);
CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON public.tasks(created_by);
CREATE INDEX IF NOT EXISTS idx_notes_contact ON public.notes(contact_id);
CREATE INDEX IF NOT EXISTS idx_notes_org ON public.notes(organization_id);
CREATE INDEX IF NOT EXISTS idx_notes_user ON public.notes(user_id);
CREATE INDEX IF NOT EXISTS idx_call_activities_contact ON public.call_activities(contact_id);
CREATE INDEX IF NOT EXISTS idx_call_activities_org ON public.call_activities(organization_id);
CREATE INDEX IF NOT EXISTS idx_call_sessions_contact ON public.call_sessions(contact_id);
CREATE INDEX IF NOT EXISTS idx_calendly_events_case ON public.calendly_events(case_id);
CREATE INDEX IF NOT EXISTS idx_calendly_events_contact ON public.calendly_events(contact_id);
CREATE INDEX IF NOT EXISTS idx_calendly_events_org ON public.calendly_events(organization_id);
CREATE INDEX IF NOT EXISTS idx_score_events_case ON public.score_events(case_id);
CREATE INDEX IF NOT EXISTS idx_score_events_org ON public.score_events(organization_id);
CREATE INDEX IF NOT EXISTS idx_score_events_rule ON public.score_events(scoring_rule_id);
CREATE INDEX IF NOT EXISTS idx_scoring_rules_profile ON public.scoring_rules(scoring_profile_id);
CREATE INDEX IF NOT EXISTS idx_scoring_rules_org ON public.scoring_rules(organization_id);
CREATE INDEX IF NOT EXISTS idx_scoring_profiles_org ON public.scoring_profiles(organization_id);
CREATE INDEX IF NOT EXISTS idx_marketing_attribution_case ON public.marketing_attribution(case_id);
CREATE INDEX IF NOT EXISTS idx_marketing_attribution_contact ON public.marketing_attribution(contact_id);
CREATE INDEX IF NOT EXISTS idx_marketing_attribution_org ON public.marketing_attribution(organization_id);
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_org ON public.webhook_endpoints(organization_id);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_org ON public.webhook_deliveries(organization_id);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint ON public.webhook_deliveries(webhook_endpoint_id);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_status ON public.webhook_deliveries(status, next_retry_at) WHERE status IN ('pending','retrying');
CREATE INDEX IF NOT EXISTS idx_api_clients_org ON public.api_clients(organization_id);
CREATE INDEX IF NOT EXISTS idx_api_requests_org ON public.api_requests(organization_id);
CREATE INDEX IF NOT EXISTS idx_api_requests_client ON public.api_requests(api_client_id);
CREATE INDEX IF NOT EXISTS idx_org_members_role ON public.organization_members(role_id);
CREATE INDEX IF NOT EXISTS idx_custom_field_values_org ON public.custom_field_values(organization_id);
CREATE INDEX IF NOT EXISTS idx_fonio_call_logs_contact ON public.fonio_call_logs(contact_id);
CREATE INDEX IF NOT EXISTS idx_user_connections_org ON public.user_connections(organization_id);
CREATE INDEX IF NOT EXISTS idx_email_messages_sync_run ON public.email_messages(sync_run_id);
CREATE INDEX IF NOT EXISTS idx_touchpoints_contact ON public.analytics_lead_touchpoints(contact_id);
CREATE INDEX IF NOT EXISTS idx_gconv_deal ON public.analytics_google_conversion_queue(deal_id);
CREATE INDEX IF NOT EXISTS idx_liconv_deal ON public.analytics_linkedin_conversion_queue(deal_id);
CREATE INDEX IF NOT EXISTS idx_system_health_org ON public.system_health_checks(organization_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_suggestions_session ON public.knowledge_suggestions(session_id);

-- Hot composite indexes for the most common access patterns
CREATE INDEX IF NOT EXISTS idx_deals_org_created ON public.deals(organization_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_deals_org_stage_score ON public.deals(organization_id, stage_id, lead_score DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_touchpoints_org_occurred ON public.analytics_lead_touchpoints(organization_id, occurred_at DESC);

-- Refresh planner stats
ANALYZE public.deals;
ANALYZE public.contacts;
ANALYZE public.analytics_lead_touchpoints;
ANALYZE public.score_events;
