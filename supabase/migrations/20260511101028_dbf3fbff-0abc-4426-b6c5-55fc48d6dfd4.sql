WITH v AS (
  INSERT INTO public.app_versions (version, headline, intro, summary, released_at)
  VALUES ('0.440', 'API-Schlüssel werden zuverlässig erzeugt',
          'Beim Anlegen eines neuen API-Schlüssels wird der Schlüssel jetzt sicher generiert, sichtbar angezeigt und lässt sich per Klick kopieren.',
          'Fix für leeres Schlüsselfeld beim Anlegen unter API & Webhooks.',
          now())
  ON CONFLICT (version) DO UPDATE SET headline=EXCLUDED.headline, intro=EXCLUDED.intro, summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, benefit, description, link, cta_label, position)
SELECT v.id, c.category::changelog_category, c.title, c.benefit, c.description, c.link, c.cta_label, c.position
FROM v, (VALUES
  ('fix','Neuer API-Schlüssel wird wieder angezeigt',
   'Du siehst den frisch erzeugten Schlüssel jetzt direkt im Dialog, kannst ihn auswählen oder per Knopf kopieren – wie es soll.',
   'Encoding auf hex umgestellt (base64url war im Worker leer); Anzeige als auswählbarer Code-Block.',
   '/admin/api','Zu API & Webhooks',10),
  ('improvement','Stabileres Feedback bei Fehlern',
   'Schlägt das Erzeugen fehl, siehst du sofort eine klare Meldung statt eines leeren Feldes.',
   'Server-Validierung der Schlüssel-Länge plus Toast-Fehlerausgabe im Dialog.',
   NULL,NULL,20)
) AS c(category, title, benefit, description, link, cta_label, position);
