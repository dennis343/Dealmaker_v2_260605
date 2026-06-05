with v as (
  insert into public.app_versions (version, summary, released_at)
  values ('0.327', 'Auswahlrahmen im Screenshot-Cropper final sichtbar (Windows/PC)', now())
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description, position)
select v.id, 'fix', 'Auswahlrahmen final sichtbar (Windows/PC)',
  'Solide schwarze Maske (60%), 3px gelber Rahmen, 2px schwarzes Outline mit Schlagschatten und 4 schwarz umrandete Eck-Marker. Damit ist der Auswahlrahmen auf jedem Display, OS und Browser garantiert sichtbar.',
  0
from v;