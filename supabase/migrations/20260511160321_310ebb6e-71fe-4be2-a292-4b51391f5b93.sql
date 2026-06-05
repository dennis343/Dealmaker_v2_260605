WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.454', now(), 'Lead-Karten in Themen-Sektionen')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'improvement', 'Lead-Karten in Themen-Sektionen',
  'Die zusätzlichen Lead-Felder sind jetzt in vier auf-/zuklappbare Sektionen gegliedert: Kontakt & Adresse, Persönliches & Potenzial, Unternehmen sowie Online & Sonstiges. Auf jeder Sektion wird angezeigt, wie viele Felder bereits ausgefüllt sind. Die Zuordnung greift automatisch auch für neue Felder.'
FROM v;