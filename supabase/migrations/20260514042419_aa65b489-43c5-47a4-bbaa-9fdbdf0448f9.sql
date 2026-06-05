
-- Outreach Campaigns
create table if not exists public.outreach_campaigns (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name            text not null,
  description     text,
  status          text not null default 'draft',
  call_mode       text not null default 'human',
  fonio_agent_id  uuid references public.fonio_agent_configs(id) on delete set null,
  call_script_id  uuid references public.call_scripts(id) on delete set null,
  target_stage    text,
  target_filter   jsonb not null default '{}'::jsonb,
  retry_max           int not null default 3,
  retry_delay_hours   int not null default 24,
  best_time_start     time not null default '09:00',
  best_time_end       time not null default '18:00',
  skip_weekends       boolean not null default true,
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  started_at      timestamptz,
  completed_at    timestamptz,
  constraint outreach_campaigns_status_check check (status in ('draft','active','paused','completed')),
  constraint outreach_campaigns_mode_check check (call_mode in ('human','ai','ai_then_human'))
);
create index if not exists idx_outreach_campaigns_org on public.outreach_campaigns(organization_id, status);

alter table public.outreach_campaigns enable row level security;

create policy "org members read campaigns" on public.outreach_campaigns
  for select using (is_org_member(organization_id));
create policy "org admins manage campaigns" on public.outreach_campaigns
  for all using (is_org_member(organization_id) and has_permission('manage_organization', organization_id))
  with check (is_org_member(organization_id) and has_permission('manage_organization', organization_id));

create trigger trg_outreach_campaigns_updated
  before update on public.outreach_campaigns
  for each row execute function public.update_updated_at_column();

-- Campaign Contacts
create table if not exists public.outreach_campaign_contacts (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.outreach_campaigns(id) on delete cascade,
  deal_id      uuid not null references public.deals(id) on delete cascade,
  assigned_to  uuid references auth.users(id) on delete set null,
  status       text not null default 'pending',
  attempts     int not null default 0,
  last_attempt_at  timestamptz,
  next_attempt_at  timestamptz,
  outcome          text,
  outcome_notes    text,
  fonio_call_log_id uuid references public.fonio_call_logs(id) on delete set null,
  added_at     timestamptz not null default now(),
  unique(campaign_id, deal_id),
  constraint occ_status_check check (status in ('pending','calling','reached','not_reached','done','skipped'))
);
create index if not exists idx_occ_campaign on public.outreach_campaign_contacts(campaign_id);
create index if not exists idx_occ_status   on public.outreach_campaign_contacts(status);
create index if not exists idx_occ_next     on public.outreach_campaign_contacts(next_attempt_at);

alter table public.outreach_campaign_contacts enable row level security;

create policy "org members read campaign contacts" on public.outreach_campaign_contacts
  for select using (
    exists (select 1 from public.outreach_campaigns c where c.id = campaign_id and is_org_member(c.organization_id))
  );
create policy "org admins manage campaign contacts" on public.outreach_campaign_contacts
  for all using (
    exists (select 1 from public.outreach_campaigns c where c.id = campaign_id
            and is_org_member(c.organization_id) and has_permission('manage_organization', c.organization_id))
  ) with check (
    exists (select 1 from public.outreach_campaigns c where c.id = campaign_id
            and is_org_member(c.organization_id) and has_permission('manage_organization', c.organization_id))
  );

-- Smart Dialing Reach Times
create table if not exists public.outreach_lead_call_times (
  id          uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  deal_id     uuid not null references public.deals(id) on delete cascade,
  reached_at  timestamptz not null,
  weekday     int not null,
  hour        int not null,
  via_fonio   boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists idx_olct_deal on public.outreach_lead_call_times(deal_id);
create index if not exists idx_olct_org on public.outreach_lead_call_times(organization_id);

alter table public.outreach_lead_call_times enable row level security;
create policy "org members read reach times" on public.outreach_lead_call_times
  for select using (is_org_member(organization_id));
create policy "system insert reach times" on public.outreach_lead_call_times
  for insert with check (is_org_member(organization_id));

-- Extend telephony_calls
alter table public.telephony_calls
  add column if not exists campaign_id    uuid references public.outreach_campaigns(id) on delete set null,
  add column if not exists contact_row_id uuid references public.outreach_campaign_contacts(id) on delete set null,
  add column if not exists call_outcome   text,
  add column if not exists outcome_set_at timestamptz;
create index if not exists idx_telephony_calls_campaign on public.telephony_calls(campaign_id);
