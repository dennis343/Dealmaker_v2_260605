WITH v AS (
  SELECT id FROM public.app_versions WHERE version = '0.423' LIMIT 1
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.cat::changelog_category, c.title, c.descr, c.pos FROM v,
(VALUES
  ('feature', 'Video-Dienste pro Nutzer', 'Im Profil unter „Video-Dienste" können Nutzer jetzt Zoom oder Google Meet per OAuth verbinden oder einen festen Fallback-Link hinterlegen.', 1),
  ('feature', 'Automatische Meeting-Links', 'Phasen-Automationen mit „Video-Aktion" erzeugen jetzt echte Zoom-/Meet-Termine über den hinterlegten Standard-Dienst des Lead-Eigentümers.', 2),
  ('admin', 'Video-Dienste Admin-Übersicht', 'Im Adminbereich → Kanäle & Integrationen zeigt eine Read-only-Tabelle Status, Standard und letzte Fehler aller Nutzerverbindungen.', 3)
) AS c(cat, title, descr, pos);