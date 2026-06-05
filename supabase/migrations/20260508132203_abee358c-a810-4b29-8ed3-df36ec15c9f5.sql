INSERT INTO public.app_versions(version, summary)
VALUES ('0.336', 'Gerätekopplung stabilisiert: QR-Links verwenden wieder einen gültigen Kopplungscode und Login-Redirects laufen nicht mehr in Schleifen.')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'fix', 'Gerätekopplung mit gültigem Token', 'Der Geräte-QR-Code erzeugt wieder einen gültigen Kopplungslink statt eines leeren Tokens. Zusätzlich werden fehlerhafte Rücksprung-Links zur Anmeldung abgefangen, damit die Kopplung nach dem Login nicht in einer Endlosschleife hängen bleibt.', 1
FROM public.app_versions
WHERE version = '0.336'
  AND NOT EXISTS (
    SELECT 1
    FROM public.changelog_entries ce
    WHERE ce.version_id = public.app_versions.id
      AND ce.title = 'Gerätekopplung mit gültigem Token'
  );