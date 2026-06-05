WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.507', now(), 'Auflegen beendet API-Calls (Placetel/Twilio/sipgate) tatsächlich an der Telefonanlage; bei Mobil-/Soft-Phone klare Anweisung am Endgerät aufzulegen.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c::changelog_category, t.title, t.description, t.pos
FROM v, (VALUES
  ('fix', 'Auflegen beendet Call wirklich', 'Der „Auflegen"-Button im Aktiv-Anruf-Overlay sendet jetzt einen Hangup an die konfigurierte Telefonanlage (Placetel DELETE /calls/:id, Twilio Calls Status=completed, sipgate DELETE /sessions/calls/:id) — der Call wird nicht mehr nur lokal geschlossen.', 0),
  ('improvement', 'Klares Feedback je Anruf-Medium', 'Bei API-Telefonie kommt eine Bestätigung („Anruf bei <Anbieter> beendet"); bei Mobil-/Soft-Phone-Calls (tel:/callto:) erscheint eine deutliche Hinweis-Toast „bitte am Endgerät auflegen".', 1),
  ('improvement', 'Auflegen-Button im Power-Dialer', 'Im Power-Dialer steht während eines API-Anrufs ein eigener „Auflegen"-Button bereit, statt nur auf das Webhook-Hangup zu warten.', 2),
  ('improvement', 'DB-Status sofort konsistent', 'Beim Auflegen wird die telephony_calls-Zeile sofort auf „ended" gesetzt (mit hangup_by=user und hangup_cause), auch wenn der Anbieter den Webhook verzögert nachreicht.', 3)
) AS t(c, title, description, pos);