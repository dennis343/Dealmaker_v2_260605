with v as (
  insert into public.app_versions (version, released_at, summary)
  values ('0.451', now(), 'Anruf-Notizen sprachlich verständlich')
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description)
select v.id, 'improvement'::changelog_category,
  'KI-Anrufnotizen werden in Klartext angezeigt',
  'Die Wirkungs-Kennzahlen am Ende der Anruf-Zusammenfassung erscheinen nicht mehr als technischer JSON-Block, sondern als verständliche Liste mit deutschen Bezeichnungen, Skala 0–100 und einer Einordnung (sehr niedrig bis sehr hoch). Bestehende Notizen werden beim Anzeigen automatisch lesbar gemacht.'
from v;