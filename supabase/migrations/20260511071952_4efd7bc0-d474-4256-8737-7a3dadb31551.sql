WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.414','Keyword-Cloud, Zeit-Heatmap, Score-Histogramm', now())
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature', 'Overview erweitert',
'Drei neue Widgets auf der Marketing-Übersicht: Keyword-/UTM-Term-Cloud, Wochentag×Stunde-Heatmap der Lead-Eingänge, Lead-Score-Histogramm in 10er-Bins.', 1 FROM v;