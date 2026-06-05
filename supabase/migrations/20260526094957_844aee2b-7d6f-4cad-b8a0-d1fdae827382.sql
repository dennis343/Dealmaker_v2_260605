
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.654', now(), 'Live-Sparring wieder lauffähig und Aufgabenliste deutlich aufgeräumt.')
  ON CONFLICT (version) DO UPDATE SET released_at = EXCLUDED.released_at, summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::public.changelog_category, c.title, c.description, c.position FROM v, (VALUES
  ('fix', 'Live-Sparring wieder lauffähig', 'OpenAI Realtime API auf das neue GA-Endpoint /v1/realtime/calls umgestellt – das Beta-Shape wurde von OpenAI abgeschaltet.', 1),
  ('improvement', 'Aufgaben: „Nur meine" Filter', 'Aufgabenliste zeigt standardmäßig nur Aufgaben, die dir zugewiesen sind oder die du erstellt hast. Erledigte werden optional ausgeblendet.', 2),
  ('improvement', 'Aufgaben optisch klarer', 'Erledigte Aufgaben sind durchgestrichen und abgesetzt, Status-Badges sind farblich unterscheidbar.', 3)
) AS c(category, title, description, position);
