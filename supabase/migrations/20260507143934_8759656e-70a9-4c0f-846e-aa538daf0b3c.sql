
INSERT INTO public.app_versions (version, summary, released_at)
VALUES ('0.314', 'Telefonie-Konfig, CSV/ICS-Exporte, 2FA, Rate-Limit & Saved-Views-Schema', now())
ON CONFLICT DO NOTHING;

WITH v AS (SELECT id FROM public.app_versions WHERE version='0.314')
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c, t, d, p FROM v, (VALUES
  ('feature'::changelog_category, 'Telefonie-Provider konfigurierbar', 'Admin-Bereich „Telefonie": Auswahl zwischen tel:, sipgate-Desktop, Twilio oder Custom-URL-Template für Click-to-Call.', 1),
  ('feature'::changelog_category, 'CSV-Export Leads', 'Lead-Übersicht erlaubt Export der aktuell gefilterten Liste als Excel-kompatibles CSV.', 2),
  ('feature'::changelog_category, 'ICS-Download Termine', 'Calendly-Termine lassen sich als .ics-Datei für Outlook/Google herunterladen.', 3),
  ('feature'::changelog_category, '2FA / TOTP', 'Neue Sicherheitsseite für TOTP-Enrollment mit QR-Code; Login fragt bei aktivem Faktor automatisch den Code ab.', 4),
  ('security'::changelog_category, 'Inbound-API Rate-Limit', 'Pro API-Client konfigurierbares Minuten-Limit (Default 120/Min), Antwort 429 + Retry-After bei Überschreitung.', 5),
  ('feature'::changelog_category, 'Saved-Views Schema', 'Tabelle für persönliche Filter angelegt (RLS strikt pro Nutzer), bereit für UI-Anbindung.', 6)
) AS x(c,t,d,p)
ON CONFLICT DO NOTHING;
