WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.329', now(), 'Power Dialer: Pausierbarer Nacharbeit-Countdown')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT v.id, 'feature', 'Nacharbeit-Countdown im Power Dialer',
'Nach jedem Anruf läuft jetzt ein 10-Sekunden-Countdown (konfigurierbar), bevor der nächste Kontakt automatisch gewählt wird. Der Countdown lässt sich mit „Pause für Nacharbeit" anhalten – damit bleibt Zeit für Wiedervorlagen, Notizen oder das Erfassen des Anrufergebnisses. Mit „Fortsetzen" läuft der Auto-Dialer weiter, mit „Sofort weiter" wird der nächste Lead direkt angewählt.'
FROM v;