with v as (
  insert into public.app_versions (version, released_at, summary)
  values ('0.532', now(), 'Sidebar: Auswertung standardmäßig aufgeklappt')
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description, position)
select id, 'improvement', 'Auswertung standardmäßig aufgeklappt', 'Die Sidebar-Gruppe Auswertung (Sales-Controlling, Reporting, Marketing Analytics) ist jetzt beim ersten Öffnen aufgeklappt statt eingeklappt.', 0 from v;