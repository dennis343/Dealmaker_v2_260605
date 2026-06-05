WITH v AS (
  INSERT INTO public.app_versions(version, released_at, summary)
  VALUES ('0.358', now(), 'Gerätekopplung: klare Session-Fehlermeldung statt irreführender Token-Fehler.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT v.id, 'fix'::changelog_category, 'Gerätekopplung: klare Session-Fehlermeldung',
       'Wenn die Session abgelaufen ist, zeigt der Kopplungs-Dialog jetzt "Sitzung abgelaufen. Bitte erneut anmelden" statt der irreführenden Meldung, der Code könne nicht erzeugt werden.'
FROM v;