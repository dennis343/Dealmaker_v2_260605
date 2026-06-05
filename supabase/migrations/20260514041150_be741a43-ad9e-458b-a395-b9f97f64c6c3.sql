
WITH v AS (
  INSERT INTO public.app_versions (version, summary, released_at)
  VALUES ('0.536', 'Live Coach: Bildschirm-Analyse während Videocalls', now())
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position FROM v, (VALUES
  ('feature', 'Bildschirm-Analyse im Live Coach',
    'Während eines Videocalls kann der Berater seine Bildschirmfreigabe von der KI mitlesen lassen. Die KI erkennt Inhaltstyp (Preistabelle, Dokument, Konkurrenzangebot, Schuldenaufstellung, Prozessübersicht …) und gibt einen kurzen, kontextbezogenen Coaching-Hinweis – nur für den Berater sichtbar.', 1),
  ('feature', 'Monitor-Toggle im Live-Coach-Header',
    'Neuer Toggle-Button (Monitor-Icon) im Live-Coach-Overlay startet bzw. beendet die Bildschirm-Analyse. Aktiv markiert ein blinkender grüner Punkt den Live-Status.', 2),
  ('feature', 'Datenschutz – Screenshots werden nicht gespeichert',
    'Screenshots werden ausschließlich live an die KI gestreamt und nach der Analyse verworfen. Das Modell ist instruiert, keine personenbezogenen Daten aus dem Bild wiederzugeben.', 3),
  ('improvement', 'Admin-Konfiguration Bildschirm-Analyse',
    'In Admin → Telefonie → Datenschutz & Einwilligung kann die Funktion aktiviert werden. Einstellbar: Analyse-Intervall (s), max. Frames pro Call und Auto-Aktivierung bei Screenshare.', 4)
) AS c(category, title, description, position);
