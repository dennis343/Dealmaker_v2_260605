WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.455', now(), 'Call Intelligence: präzisere, beleg-basierte Erkennung')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'improvement', 'Call Intelligence deutlich präziser',
  'Die Live-Auswertung nutzt jetzt das stärkere Reasoning-Modell Gemini 2.5 Pro und arbeitet beleg-basiert: jedes erkannte Signal muss eine wörtliche Belegphrase aus dem Transkript referenzieren — keine freischwebenden Stimmungsschätzungen mehr. Prosodische Beobachtungen (Tempo, Pausen, Lautstärke, Stimmlage) werden getrennt erfasst und nur dann notiert, wenn sie tatsächlich hörbar sind. Das Modell sieht zusätzlich die letzten drei Snapshots als Trendfenster und bis zu 8.000 Zeichen Vorlauf-Transkript, sodass abrupte Sprünge nur mit echtem Anlass entstehen. Ein eingebautes Domänen-Glossar (Inkasso/Schuldenregulierung) verbessert das Verständnis von Fachbegriffen wie Vollstreckungsbescheid, Pfändung oder Ratenvereinbarung. Bei stillem oder unverständlichem Audio bleiben die Werte stabil — es wird nichts geraten.'
FROM v;