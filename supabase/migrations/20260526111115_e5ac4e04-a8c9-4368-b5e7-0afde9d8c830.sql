WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.664', now(), 'Sparring-URL ohne https:// akzeptiert')
  ON CONFLICT (version) DO UPDATE SET summary=EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'fix', 'Sparring: Kunden-Website ohne https:// akzeptiert',
       'Das Schema (https://) wird automatisch ergänzt, wenn nur "www.firma.de" eingegeben wird. Enter startet den Abruf direkt.'
FROM v;