with v as (
  insert into public.app_versions (version, released_at, summary)
  values ('0.452', now(), 'Audio-Geräte testen (Mikro & Lautsprecher)')
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description)
select v.id, 'feature'::changelog_category,
  'Mikrofon und Lautsprecher direkt im Profil testen',
  'Im Profil unter „Geräte" lässt sich jetzt das bevorzugte Mikrofon und Ausgabegerät (Kopfhörer/Lautsprecher) auswählen. Ein Live-Pegelbalken zeigt den Eingang an, eine 4-Sekunden-Probeaufnahme kann sofort wiedergegeben werden, und ein Testton prüft das Ausgabegerät.'
from v;