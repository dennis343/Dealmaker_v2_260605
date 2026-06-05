WITH v AS (
  INSERT INTO public.app_versions (version, summary)
  VALUES ('0.592', 'Beta-Phase eingeläutet: Beta-Badge im Header, ungenutzter AddonCheckoutDialog entfernt.')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('improvement','Beta-Badge im Header','Im oberen rechten Bereich des Headers wird jetzt ein dezentes "Beta"-Badge angezeigt, um Nutzer auf den Beta-Status der Anwendung hinzuweisen.',1),
  ('improvement','Ungenutzten Add-on-Checkout-Dialog entfernt','Die Datei AddonCheckoutDialog wurde entfernt, da die Add-on-Buchung in der Beta direkt über den ConfirmDialog läuft. Stripe-Anbindung folgt nach der Beta.',2)
) AS c(category,title,description,position);