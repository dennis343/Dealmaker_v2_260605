WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.469', now(), 'Coach-Heatmap & Zeitverlauf')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'feature'::changelog_category,
  'Coach-Heatmap & Zeitverlauf',
  'Im Skript-Performance-Dashboard zeigt eine neue Heatmap pro Sektion, wo der Live-Coach am häufigsten warnt oder Chancen meldet — inkl. Hilfsquote pro Sektion. Zusätzlich visualisiert ein Tagesverlauf, wie sich Tipp-Menge und Bewertung über die Zeit entwickeln.',
  'Du erkennst auf einen Blick, welche Sektionen Reibung erzeugen und ob deine Skript-Iterationen die Tipp-Qualität messbar verbessern.'
FROM v;