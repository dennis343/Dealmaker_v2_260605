WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.508', now(), 'Add-on-Aufpreis korrigiert (25 %) und FAQ ergänzt')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('fix', 'Add-on-Aufpreis korrigiert (25 %)', 'Marketing Analytics & Call Intelligence sind separate Add-ons mit jeweils 25 % Aufschlag auf die Hauptlizenz. Hilfetexte, Billing-Buttons und Analytics-Hinweis aktualisiert.', 0),
  ('improvement', 'FAQ: Add-ons & Tarif', 'Neuer FAQ-Eintrag in der Hilfe erklärt Marketing Analytics und Call Intelligence als optionale Add-ons mit Verlinkung zu Tarif-Übersicht und Abrechnung.', 1)
) AS c(category, title, description, position);