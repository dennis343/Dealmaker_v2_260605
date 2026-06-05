with v as (
  insert into public.app_versions (version, released_at, summary)
  values ('0.453', now(), 'Doppelten Compliance-Hinweis aus Anrufnotizen entfernt')
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description)
select v.id, 'improvement'::changelog_category,
  'Anrufnotizen ohne redundanten Hinweistext',
  'Der Hinweis „KI-gestützte Wirkungseinschätzung, keine objektive Emotionserkennung, keine Diagnose" erscheint nicht mehr unter jedem Eintrag. Bestehende Notizen werden beim Anzeigen automatisch bereinigt.'
from v;