WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.468', now(), 'Live-Coach lernt aus Feedback')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'improvement'::changelog_category,
  'Live-Coach lernt aus Feedback',
  'Tipps, die als „nicht hilfreich" markiert wurden, werden dem Coaching-Modell pro Sektion als Negativbeispiele übergeben. Als „hilfreich" bewertete Tipps dienen als Stilvorlage.',
  'Tipp-Qualität steigt automatisch mit jedem Feedback.'
FROM v;