create table if not exists public.score_scales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  scale_key text not null,
  label text not null,
  description text,
  unit text not null default '',
  min_value numeric not null default 0,
  max_value numeric not null default 100,
  direction text not null default 'higher_is_better',
  bands jsonb not null default '[]'::jsonb,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, scale_key)
);

create index if not exists idx_score_scales_org on public.score_scales(organization_id);

alter table public.score_scales enable row level security;

drop policy if exists "ss_select_org" on public.score_scales;
create policy "ss_select_org" on public.score_scales
  for select to authenticated
  using (is_org_member(organization_id));

drop policy if exists "ss_manage" on public.score_scales;
create policy "ss_manage" on public.score_scales
  for all to authenticated
  using (is_org_member(organization_id) and has_permission('manage_scoring', organization_id))
  with check (is_org_member(organization_id) and has_permission('manage_scoring', organization_id));

drop policy if exists "ss_demo_no_insert" on public.score_scales;
create policy "ss_demo_no_insert" on public.score_scales
  as restrictive for insert to authenticated
  with check (not is_demo_user(auth.uid()));
drop policy if exists "ss_demo_no_update" on public.score_scales;
create policy "ss_demo_no_update" on public.score_scales
  as restrictive for update to authenticated
  using (not is_demo_user(auth.uid())) with check (not is_demo_user(auth.uid()));
drop policy if exists "ss_demo_no_delete" on public.score_scales;
create policy "ss_demo_no_delete" on public.score_scales
  as restrictive for delete to authenticated
  using (not is_demo_user(auth.uid()));

create or replace function public.ensure_default_score_scales(_org uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  defaults jsonb := '[
    {"scale_key":"lead_score","label":"Lead-Score","description":"Wie wertvoll ist dieser Lead aktuell? Höher = mehr Potenzial.","unit":"Punkte","min_value":0,"max_value":100,"direction":"higher_is_better","bands":[
      {"key":"low","label":"Geringes Potenzial","min":0,"max":24,"tone":"poor"},
      {"key":"watch","label":"Beobachten","min":25,"max":49,"tone":"neutral"},
      {"key":"warm","label":"Heißer Lead","min":50,"max":79,"tone":"good"},
      {"key":"top","label":"Top-Priorität","min":80,"max":100,"tone":"excellent"}
    ]},
    {"scale_key":"call_score_delta","label":"Anruf-Wirkung","description":"Wie hat dieser Anruf den Lead-Score verändert?","unit":"Δ Punkte","min_value":-50,"max_value":50,"direction":"higher_is_better","bands":[
      {"key":"strong_neg","label":"Stark verschlechtert","min":-50,"max":-10,"tone":"poor"},
      {"key":"slight_neg","label":"Leicht verschlechtert","min":-9,"max":-1,"tone":"neutral"},
      {"key":"flat","label":"Keine Veränderung","min":0,"max":0,"tone":"neutral"},
      {"key":"slight_pos","label":"Leicht verbessert","min":1,"max":9,"tone":"good"},
      {"key":"strong_pos","label":"Stark verbessert","min":10,"max":50,"tone":"excellent"}
    ]},
    {"scale_key":"appointment_show_rate","label":"Termin-Erscheinungs-Rate","description":"Wie viele Termine werden tatsächlich wahrgenommen?","unit":"%","min_value":0,"max_value":100,"direction":"higher_is_better","bands":[
      {"key":"poor","label":"Kritisch","min":0,"max":39,"tone":"poor"},
      {"key":"fair","label":"Verbesserungswürdig","min":40,"max":59,"tone":"neutral"},
      {"key":"good","label":"Solide","min":60,"max":79,"tone":"good"},
      {"key":"excellent","label":"Sehr gut","min":80,"max":100,"tone":"excellent"}
    ]},
    {"scale_key":"no_show_rate","label":"No-Show-Quote","description":"Wie viele Termine werden nicht wahrgenommen? Niedriger = besser.","unit":"%","min_value":0,"max_value":100,"direction":"lower_is_better","bands":[
      {"key":"excellent","label":"Sehr gut","min":0,"max":9,"tone":"excellent"},
      {"key":"good","label":"Solide","min":10,"max":19,"tone":"good"},
      {"key":"fair","label":"Verbesserungswürdig","min":20,"max":34,"tone":"neutral"},
      {"key":"poor","label":"Kritisch","min":35,"max":100,"tone":"poor"}
    ]},
    {"scale_key":"conversion_rate","label":"Abschlussquote","description":"Anteil gewonnener Leads.","unit":"%","min_value":0,"max_value":100,"direction":"higher_is_better","bands":[
      {"key":"poor","label":"Kritisch","min":0,"max":4,"tone":"poor"},
      {"key":"fair","label":"Verbesserungswürdig","min":5,"max":14,"tone":"neutral"},
      {"key":"good","label":"Solide","min":15,"max":29,"tone":"good"},
      {"key":"excellent","label":"Sehr gut","min":30,"max":100,"tone":"excellent"}
    ]},
    {"scale_key":"answer_rate","label":"Erreichbarkeits-Rate","description":"Wie oft wird ein Anruf entgegengenommen?","unit":"%","min_value":0,"max_value":100,"direction":"higher_is_better","bands":[
      {"key":"poor","label":"Kritisch","min":0,"max":14,"tone":"poor"},
      {"key":"fair","label":"Verbesserungswürdig","min":15,"max":29,"tone":"neutral"},
      {"key":"good","label":"Solide","min":30,"max":49,"tone":"good"},
      {"key":"excellent","label":"Sehr gut","min":50,"max":100,"tone":"excellent"}
    ]},
    {"scale_key":"coaching_avg_score_delta","label":"Ø Coaching-Wirkung","description":"Durchschnittliche Score-Veränderung pro Anruf eines Vertrieblers.","unit":"Δ Punkte","min_value":-20,"max_value":20,"direction":"higher_is_better","bands":[
      {"key":"poor","label":"Coaching nötig","min":-20,"max":-3,"tone":"poor"},
      {"key":"neutral","label":"Neutral","min":-2,"max":1,"tone":"neutral"},
      {"key":"good","label":"Wirksam","min":2,"max":5,"tone":"good"},
      {"key":"excellent","label":"Sehr wirksam","min":6,"max":20,"tone":"excellent"}
    ]}
  ]'::jsonb;
  rec jsonb;
begin
  for rec in select * from jsonb_array_elements(defaults)
  loop
    insert into public.score_scales (
      organization_id, scale_key, label, description, unit,
      min_value, max_value, direction, bands, is_system
    ) values (
      _org,
      rec->>'scale_key',
      rec->>'label',
      rec->>'description',
      rec->>'unit',
      (rec->>'min_value')::numeric,
      (rec->>'max_value')::numeric,
      rec->>'direction',
      rec->'bands',
      true
    )
    on conflict (organization_id, scale_key) do nothing;
  end loop;
end$$;

revoke execute on function public.ensure_default_score_scales(uuid) from public, anon;
grant execute on function public.ensure_default_score_scales(uuid) to authenticated, service_role;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.ensure_default_score_scales(o.id);
  end loop;
end$$;

create or replace function public.handle_new_org_score_scales()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ensure_default_score_scales(new.id);
  return new;
end$$;

drop trigger if exists trg_new_org_score_scales on public.organizations;
create trigger trg_new_org_score_scales
  after insert on public.organizations
  for each row execute function public.handle_new_org_score_scales();