WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.561', now(), 'Onboarding-Tour: klarere Sprache, einheitliche Modulnamen')
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'improvement', 'Onboarding-Tour überarbeitet',
       'Die Willkommens-Tour spricht jetzt einheitlich von „Outreach“ (statt Power-Dialer), erklärt Ergebnis-Disposition, Voicemail-Drop, Telefonie-Einrichtung, blockierte Anrufe und Call Intelligence ohne Fachjargon. Jeder Schritt gibt Orientierung statt offener Fragen.',
       1
FROM v;