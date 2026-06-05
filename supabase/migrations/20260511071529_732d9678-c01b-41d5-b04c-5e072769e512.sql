WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.412','Sankey-Funnel-Visualisierung', now())
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature', 'Sankey-Funnel', 'Funnel-Seite mit echtem Sankey-Chart inkl. Quellen-Aufschlüsselung und Drop-off-Strömen.', 1 FROM v;