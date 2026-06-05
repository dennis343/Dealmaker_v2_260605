WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.413','Heatmap Schulden × Kanal finalisiert', now())
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Matrix-Heatmap',
'Heatmap mit Zeilen-/Spalten-Summen, kontrastierender Textfarbe für dunkle Zellen, ausführlichem Tooltip (Wert + % vom Maximum) und Farbskala-Legende.', 1 FROM v;