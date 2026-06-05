INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.362', now(), 'Fix: Anruf-Button öffnet nicht mehr automatisch Zoom')
ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'fix'::changelog_category, 'Anrufen ohne Zoom-Hijack', 'Klick auf „Anrufen“ öffnet ohne konfigurierte API-Telefonie nun ein kleines Auswahl-Popover (Nummer kopieren, tel:, callto:) statt direkt Zoom (oder einen anderen am System registrierten tel:-Handler) zu starten. Mit eingerichtetem Anbieter (Sipgate, Placetel, Twilio, Custom) wird weiterhin direkt gewählt.'
FROM public.app_versions WHERE version = '0.362';