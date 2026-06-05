WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.506', now(), 'Notizen: Datum prominent als Header über jeder Notiz, schnellere Orientierung in der Liste.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement'::changelog_category, 'Datum der Notiz hervorgehoben', 'Das Notiz-Datum erscheint jetzt deutlich größer und fett oberhalb des Notiztextes — schnellerer Überblick in der Notizliste.', 0
FROM v;