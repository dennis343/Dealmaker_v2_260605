-- Meta Conversion Queue
create table public.analytics_meta_conversion_queue (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  fbp text,
  fbc text,
  fbclid text,
  email_sha256 text,
  phone_sha256 text,
  conversion_name text not null default 'Lead',
  conversion_time timestamptz not null default now(),
  conversion_value numeric(10,2),
  status text not null default 'pending',
  uploaded_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);
alter table public.analytics_meta_conversion_queue enable row level security;
create index idx_meta_conv_org on public.analytics_meta_conversion_queue(organization_id);
create index idx_meta_conv_status on public.analytics_meta_conversion_queue(status);
create index idx_meta_conv_pending on public.analytics_meta_conversion_queue(organization_id, created_at) where status = 'pending';

create policy meta_conv_select_org on public.analytics_meta_conversion_queue
  for select using (is_org_member(organization_id));
create policy meta_conv_admin_all on public.analytics_meta_conversion_queue
  for all using (has_permission('manage_organization', organization_id))
  with check (has_permission('manage_organization', organization_id));

-- TikTok Conversion Queue
create table public.analytics_tiktok_conversion_queue (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  ttclid text,
  email_sha256 text,
  phone_sha256 text,
  conversion_name text not null default 'Lead',
  conversion_time timestamptz not null default now(),
  conversion_value numeric(10,2),
  status text not null default 'pending',
  uploaded_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);
alter table public.analytics_tiktok_conversion_queue enable row level security;
create index idx_tt_conv_org on public.analytics_tiktok_conversion_queue(organization_id);
create index idx_tt_conv_status on public.analytics_tiktok_conversion_queue(status);
create index idx_tt_conv_pending on public.analytics_tiktok_conversion_queue(organization_id, created_at) where status = 'pending';

create policy tt_conv_select_org on public.analytics_tiktok_conversion_queue
  for select using (is_org_member(organization_id));
create policy tt_conv_admin_all on public.analytics_tiktok_conversion_queue
  for all using (has_permission('manage_organization', organization_id))
  with check (has_permission('manage_organization', organization_id));

-- Marketing Alerts
create table public.analytics_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null,
  severity text not null default 'warning',
  message text not null,
  payload jsonb,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.analytics_alerts enable row level security;
create index idx_alerts_org_created on public.analytics_alerts(organization_id, created_at desc);
create index idx_alerts_open on public.analytics_alerts(organization_id) where resolved_at is null;
create unique index uniq_alerts_open_kind on public.analytics_alerts(organization_id, kind) where resolved_at is null;

create policy alerts_select_org on public.analytics_alerts
  for select using (is_org_member(organization_id));
create policy alerts_resolve on public.analytics_alerts
  for update using (is_org_member(organization_id))
  with check (is_org_member(organization_id));