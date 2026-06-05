with v as (
  insert into public.app_versions (version, released_at, summary)
  values ('0.564', now(), 'Bewertungs-Skalen systemweit mit konfigurierbaren Bändern')
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description, position)
select v.id, 'feature'::changelog_category, t.title, t.description, t.position
from v, (values
  ('Bewertungs-Skalen mit Bezugsrahmen',
   'Jede Zahl im System hat jetzt einen klaren Bezugsrahmen: kritisch (rot), neutral (grau), positiv (blau), sehr gut (grün). Lead-Score, Anruf-Wirkung und Coaching-Wirkung sind sofort einordbar — Tooltip zeigt das komplette Band-Schema.',
   1),
  ('Skalen organisationsweit konfigurierbar',
   'Neuer Admin-Bereich „Bewertungs-Skalen": pro Organisation können Schwellenwerte und Bänder für Lead-Score, Termin-Quoten, No-Show-Rate, Abschlussquote, Erreichbarkeit und Coaching-Wirkung frei festgelegt werden.',
   2)
) as t(title, description, position);