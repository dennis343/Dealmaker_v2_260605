WITH v AS (
  INSERT INTO public.app_versions(version, released_at, summary)
  VALUES ('0.410', now(), 'CSV-Export & Conversion-Cron')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, c::changelog_category, t, d, p FROM v, (VALUES
  ('feature','CSV-Export in Marketing Analytics','Übersicht, Kampagnen-Drill und CPA-Tabelle haben jetzt einen "CSV"-Button. Excel-freundlich (Semikolon, BOM).',0),
  ('feature','Conversion-Uploads laufen automatisch','pg_cron triggert alle 5 Minuten /hooks/google-conversion-upload und /hooks/linkedin-conversion-upload. Pending-Konversionen werden ohne manuelles Zutun an Google Ads und LinkedIn übertragen.',1)
) AS x(c,t,d,p);