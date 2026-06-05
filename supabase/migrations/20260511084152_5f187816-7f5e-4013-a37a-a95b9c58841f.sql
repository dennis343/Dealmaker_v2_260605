-- Add do_not_contact flag to contacts (used by phase automations skip rule)
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS do_not_contact boolean NOT NULL DEFAULT false;

-- Version bump for the bug-fix release
WITH v AS (
  INSERT INTO public.app_versions(version, released_at, summary)
  VALUES ('0.426', now(), 'Bugfixes für Phasen-Automationen: Tasks werden korrekt erstellt, Do-Not-Contact-Schutz funktioniert, Banner für Video-Integrationen zeigt korrekten Status')
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, c, t, d, p FROM v, (VALUES
  ('fix'::changelog_category, 'Aufgaben aus Automationen funktionieren wieder', 'Spaltenname für Fälligkeit korrigiert (due_at statt due_date) – Aufgaben werden jetzt zuverlässig angelegt.', 1),
  ('fix'::changelog_category, 'Do-Not-Contact-Schutz in Automationen', 'Neue Spalte „nicht kontaktieren" in Kontakten; Automationen überspringen markierte Kontakte sauber.', 2),
  ('fix'::changelog_category, 'Banner „Kein Video-Dienst verbunden"', 'Erkennt verbundene Zoom/Google-Meet-Konten jetzt zuverlässig (Status „active").', 3),
  ('fix'::changelog_category, 'Manuelle Video-Links bevorzugen', 'Bei „Manuellen Link verwenden" wird kein API-Call mehr versucht; nur der hinterlegte Fallback-Link wird genutzt.', 4)
) AS c(c,t,d,p);