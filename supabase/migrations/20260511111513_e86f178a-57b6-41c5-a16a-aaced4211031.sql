with v as (
  insert into public.app_versions (version, released_at, summary)
  values ('0.450', now(), 'Call Intelligence am Lead repariert')
  on conflict (version) do update set summary = excluded.summary
  returning id
)
insert into public.changelog_entries (version_id, category, title, description)
select v.id, 'fix'::changelog_category,
  'Call Intelligence am Lead zeigt jetzt analysierte Gespräche',
  'Die Lead-Detailansicht las bisher aus einer leeren Quelle und blieb daher trotz erfolgreich analysierter Anrufe leer. Sie liest jetzt direkt die Live-Snapshots und die KI-Zusammenfassung und stellt Bilanz, KPIs, Einwände, Kaufsignale, Wirkungsindikatoren, Folgeaufgaben sowie Live-Empfehlungen und Transkript dar.'
from v;