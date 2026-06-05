WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.505', now(), 'Bug-Reporter: Einreicher und kopierbare Fehlercodes der Seite werden in den Bug-Details angezeigt.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM v, (VALUES
  ('Bug-Reporter zeigt Einreicher', 'In der Bug-Liste und im Detail-Dialog ist sofort sichtbar, wer eine Meldung eingereicht hat (Name + E-Mail).', 0),
  ('Fehlercodes der Seite kopierbar', 'Die automatisch erfassten Fehlercodes der Seite werden im Bug-Detail mit Stack, Zeitstempel und Copy-Buttons (einzeln oder alle auf einmal) dargestellt.', 1)
) AS t(title, description, pos);