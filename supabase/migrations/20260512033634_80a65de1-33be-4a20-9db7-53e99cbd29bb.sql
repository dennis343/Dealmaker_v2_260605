WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.471', now(), 'Navigations-Review: klarere Hauptsidebar + Hilfstexte in allen Untermenüs')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'improvement'::changelog_category,
  'Navigation aufgeräumt & überall mit Hilfstexten',
  'Die Hauptsidebar wurde sortiert (Leads → Pipeline → Aufgaben → Termine → Automationen) und der doppelte „E-Mail-Vorlagen"-Eintrag entfernt – Vorlagen sind weiterhin direkt aus den Phasen-Automationen erreichbar. In Profil, Marketing-Analytics und Administration bekommen jetzt alle Tabs und Untermenüs eine kurze Hover-Beschreibung. Zusätzlich erscheint im Profil unter den Tabs und in der Admin-Konsole oberhalb des Inhalts ein Mini-Untertitel, der erklärt, was die aktuelle Unterseite macht.',
  'Neue Nutzer:innen finden sich auf Anhieb zurecht, ohne raten zu müssen, was sich hinter einem Menüpunkt verbirgt – jeder Klick wird vorab in einem Satz erklärt.'
FROM v;