WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.491', now(), 'Live-Gesprächsradar: schneller (kein Timeout mehr) und mobil endlich brauchbar.')
  ON CONFLICT (version) DO UPDATE SET released_at = EXCLUDED.released_at
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, 'fix', 'Live-Gesprächsradar: Timeouts behoben & Mobile-Layout',
  'Live Call Intelligence läuft jetzt auf gemini-2.5-flash mit 12s Hard-Timeout (statt 22s auf gemini-2.5-pro). Damit verschwindet der „Auswertung verzögert (Timeout)"-Banner und das Live-Skript bricht nicht mehr ab. Der Header des Radars wurde so umgebaut, dass „Beenden & zusammenfassen" auf Mobile nicht mehr aus dem Container schießt — Buttons brechen sauber um, Label kürzt sich auf kleinen Viewports. Floating-Overlay nutzt auf Mobile die volle Breite.',
  'Coaching kommt während des Calls verlässlich an — auch unterwegs auf dem Handy.',
  0
FROM v;