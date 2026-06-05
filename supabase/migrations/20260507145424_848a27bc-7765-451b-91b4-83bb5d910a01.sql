DO $$
DECLARE _vid uuid;
BEGIN
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.317', 'Calendly: stilles Speicher-Fail behoben + klares Verbindungs-Feedback', now())
  RETURNING id INTO _vid;
  INSERT INTO public.changelog_entries(version_id, category, title, description, position) VALUES
  (_vid, 'fix', 'Calendly: stilles Upsert-Fail behoben', 'savePersonalAccessToken hat DB-Fehler verschluckt – Verbindung wurde nie gespeichert. Fehler werden jetzt korrekt durchgereicht.', 1),
  (_vid, 'feature', 'Calendly: prominentes Verbindungs-Feedback', 'Grüner Status-Banner mit Account, Scheduling-URL und letztem Verifizierungs-Zeitpunkt nach erfolgreicher Verbindung.', 2),
  (_vid, 'feature', 'Calendly: Live-Test-Button', 'Neuer Button „Verbindung jetzt testen" ruft Calendly /users/me und aktualisiert den Status.', 3);
END $$;