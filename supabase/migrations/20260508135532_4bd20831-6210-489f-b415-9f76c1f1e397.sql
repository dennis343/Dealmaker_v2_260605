INSERT INTO public.app_versions (version, summary)
VALUES ('0.339', 'Gerätekopplung repariert: Der Pairing-Link wird nicht mehr von der alten Geräte-Weiterleitung blockiert.')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT id, 'fix', 'Gerätekopplung wirklich abgeschlossen', 'Die alte Weiterleitung von /devices auf das neue Profil hat versehentlich auch /devices/pair blockiert. Dadurch wurde nach dem Scan nie die Pairing-Seite ausgeführt und kein Gerät im Backend gespeichert. /devices/pair bleibt jetzt erreichbar und leitet nach erfolgreicher Kopplung sauber zurück zur Geräteübersicht.', 1
FROM public.app_versions
WHERE version = '0.339'
  AND NOT EXISTS (
    SELECT 1
    FROM public.changelog_entries ce
    WHERE ce.version_id = app_versions.id
      AND ce.title = 'Gerätekopplung wirklich abgeschlossen'
  );