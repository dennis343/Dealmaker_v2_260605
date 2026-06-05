
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.678', now(), 'Web-Push für eingehende Anrufe + abschaltbares Auto-Öffnen pro Nutzer.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature','Hintergrund-Push für eingehende Anrufe','Eingehende Anrufe lösen jetzt eine echte Web-Push-Benachrichtigung aus – auch bei gesperrtem Handy oder geschlossener App. Auf iOS funktioniert das in der zum Home-Bildschirm hinzugefügten PWA.',1),
  ('feature','Auto-Öffnen jetzt abschaltbar','Die automatische Lead-Öffnung bei eingehenden Anrufen ist standardmäßig aktiv, aber pro Nutzer in „Profil → Konto & Sicherheit → Anruf-Benachrichtigungen" abschaltbar.',2),
  ('feature','Push-Einstellung pro Nutzer in der Datenbank','Die Präferenzen (Auto-Öffnen, Push aktiv) werden geräteübergreifend gespeichert.',3)
) AS c(category,title,description,position);
