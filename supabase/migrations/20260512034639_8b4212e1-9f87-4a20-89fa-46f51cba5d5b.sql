WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.474', now(), 'Zentrale Rufnummer: klareres Feedback & einheitlicher Toggle')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'improvement'::changelog_category,
  'CentralToggle für Tabellen optimiert & klares Feedback bei fehlender Telefonie-API',
  'Der Umschalter „Zentrale Nummer" hat jetzt feste Breiten (kein Layout-Sprung in Listen), konsistente Tooltips und nennt die hinterlegte Rufnummer namentlich. Wenn die zentrale Nummer hinterlegt, die Telefonie-API aber noch nicht aktiv ist, erscheint dezent ein gelber Hinweis statt eines stillen Fehlschlags. Außerdem rendern Admin- und Analytics-Layout Label & Beschreibung der aktiven Sub-Route nur einmal pro Render (useMemo).',
  'Vertriebler erkennen sofort, ob die zentrale Nummer einsatzbereit ist; Admin-/Analytics-Bereich rendern effizienter.'
FROM v;