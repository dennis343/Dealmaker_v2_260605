WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.472', now(), 'Politur: Zentrale-Nummer-Toggle synchron, ruhiger im UI')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'improvement'::changelog_category,
  'Zentral-Toggle ist jetzt überall synchron und unauffälliger',
  'Der Schalter „Zentrale Nummer nutzen" teilt sich jetzt einen gemeinsamen Status zwischen Anrufen-Button und Power-Dialer – wird er an einer Stelle umgelegt, springt er sofort überall um (auch über mehrere Browser-Tabs hinweg). Im Inaktiv-Zustand ist der Button am Anrufen-Chip nur noch ein dezentes Icon statt eines „Zentral?"-Labels, damit Lead-Listen nicht unruhig wirken. Aktiv bleibt er klar als Pille mit Bezeichnung sichtbar. Zusätzlich wurde der Helfer für Admin-Untertitel aufgeräumt (eine statt zwei Suchen pro Render).',
  'Weniger visuelles Rauschen in Listen, garantierte Konsistenz beim Umschalten und ein etwas schnellerer Admin-Bereich.'
FROM v;