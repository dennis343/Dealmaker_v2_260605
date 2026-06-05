with v as (
  insert into public.app_versions (version, released_at, summary)
  values ('0.326', now(), 'Auswahlrahmen im Screenshot-Cropper sichtbar (auch unter Windows)')
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description, position)
select v.id, 'fix', 'Auswahlrahmen im Screenshot-Cropper sichtbar (auch unter Windows)',
  'Der gelbe Rahmen beim Markieren eines Bildausschnitts wurde durch ein SVG-Overlay mit kontrastreichem schwarzem Untergrund und animierter Marching-Ants-Kontur ersetzt. Das behebt den bekannten Fehler, bei dem der Rahmen unter Windows-Browsern (Chrome/Edge mit DPI-Scaling) unsichtbar war.',
  0
from v;