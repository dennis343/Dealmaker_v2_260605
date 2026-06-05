WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.562', now(), 'Einheitliche, anbieter-neutrale Bezeichnungen in der Oberfläche')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Funktion statt Anbieter im UI',
       'In der gesamten Oberfläche werden Funktionen jetzt anbieter-neutral benannt: „Menschlicher Anruf" statt Twilio, „KI-Voice-Agent" statt Fonio, „KI vorqualifiziert → Mensch übernimmt" statt Reach & Transfer. Outreach-Übersicht zeigt „Aktive menschliche Anrufe" und „Aktive KI-Anrufe". Konkrete Anbieternamen erscheinen nur noch in den jeweiligen Admin-Konfigurationen — die Plattform bleibt damit für andere Anbieter offen.',
       1
FROM v;