WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.470', now(), 'Zentrale Org-Telefonnummer für ausgehende Calls')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'feature'::changelog_category,
  'Zentrale Org-Nummer per Klick einschaltbar',
  'Admins können auf Account-Ebene eine zentrale Telefonnummer hinterlegen (passend zum aktiven Telefonieanbieter). Vertriebler:innen sehen am Anrufen-Button und im Power-Dialer einen Toggle „Zentrale Nummer nutzen" — wird die eigene Rufnummer von Leads blockiert, lässt sich der Versand der ausgehenden Caller-ID mit einem Klick auf die Org-Nummer umschalten. Die Wahl bleibt pro Gerät gespeichert.',
  'Geblockte oder verbrannte Rufnummern bremsen die Erreichbarkeit nicht mehr — du wechselst spontan auf eine zentrale Nummer und erhöhst die Annahmequote, ohne Setup-Aufwand pro User.'
FROM v;