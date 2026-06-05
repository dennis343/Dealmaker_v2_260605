WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.679', now(), 'Kurzes Onboarding für die Sidebar-Bereiche + Erst-Orientierung pro Modul.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature','Bereiche-Übersicht beim ersten Besuch','Neue Nutzer sehen einmalig eine kurze Erklärung in einfacher Sprache, was ARBEITEN, MODULE und AUSWERTUNG bedeuten.',1),
  ('feature','Erst-Orientierung pro Modul','Beim ersten Öffnen eines Moduls (Power Dialer, Call-Coach, Sparring, Automationen, Marketing-Analytics) erscheint oben eine kurze Karte mit Zweck und erstem Schritt. Pro Modul einzeln dauerhaft ausblendbar.',2)
) AS c(category,title,description,position);