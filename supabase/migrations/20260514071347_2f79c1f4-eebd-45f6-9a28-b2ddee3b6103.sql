WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.556', now(), 'Sicherheits-Härtung der Datenbank-Funktionen')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'security', 'DB-Funktionen gehärtet',
       'search_path für Trigger-Funktion fixiert; öffentliche EXECUTE-Rechte für interne Demo-/Trigger-Funktionen entzogen; has_active_subscription nur noch für eingeloggte Nutzer.',
       1
FROM v;