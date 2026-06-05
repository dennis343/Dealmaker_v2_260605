WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.473', now(), 'Handbuch & FAQ aktualisiert')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'improvement'::changelog_category,
  'Handbuch & FAQ um neue Funktionen erweitert',
  'Im Profil-Handbuch sind jetzt Live-Skripte & Coach, die Coach-Heatmap und die zentrale Org-Rufnummer als eigene Karten gelistet. Ganz unten gibt es einen neuen FAQ-Bereich mit Antworten zu: zentraler Rufnummer umschalten, Live-Skripte aktivieren, Coach-Heatmap lesen, Menü-Beschreibungen finden, E-Mail-Vorlagen pflegen und wo der Changelog liegt.',
  'Neue Nutzer:innen finden in Sekunden Antworten auf die häufigsten Fragen rund um die jüngsten Features – ohne Support-Ticket.'
FROM v;