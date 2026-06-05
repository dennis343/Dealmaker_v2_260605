INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement'::changelog_category, t.title, t.description, t.position
FROM public.app_versions v
CROSS JOIN (VALUES
  ('Sidebar aufgeräumt', 'Hardcodierter Brand-Name entfernt – nur noch dynamischer Instanzname. Suche in TÄGLICH-Gruppe verschoben. Doppelter "Bugs & Feedback"-Eintrag entfernt; Badge bleibt am Administration-Eintrag.', 1),
  ('Admin-Breadcrumb dynamisch', 'Der Header zeigt jetzt den dynamischen Instanznamen statt eines hardcodierten Brand-Texts.', 2),
  ('Admin-Kacheln farbig', 'Jede Admin-Kachel hat eine eigene Akzentfarbe für bessere Unterscheidbarkeit.', 3)
) AS t(title, description, position)
WHERE v.version = '0.570';