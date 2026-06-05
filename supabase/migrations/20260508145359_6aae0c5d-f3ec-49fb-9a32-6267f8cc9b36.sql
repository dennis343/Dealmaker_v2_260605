WITH v AS (
  INSERT INTO public.app_versions(version, summary, released_at)
  VALUES ('0.349', 'Power Dialer: API-Auslösung, Live-Status, Auto-Übernahme von Call-ID/Dauer', now())
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT id, 'feature',
  'Power Dialer mit echter Telefonie-API',
  'Anrufe werden jetzt direkt über die konfigurierte Telefonanlage (Placetel, sipgate, Twilio, generisch) ausgelöst. Status (Klingelt, Angenommen, Beendet), Call-ID, Start-/Endzeit und Dauer werden per Webhook live übernommen. Nach dem Auflegen öffnet sich der Ergebnis-Dialog automatisch mit vorausgefüllter Dauer und Call-Metadaten — der Auto-Modus wartet, bis die Nacharbeit erfasst ist.'
FROM v;