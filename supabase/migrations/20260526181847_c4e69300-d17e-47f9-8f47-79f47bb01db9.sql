WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.675', now(), 'Aufgewertete Login-Seite mit klarer Nutzen-Story.')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit)
SELECT v.id, 'improvement', 'Login-Seite als Verkaufsbühne',
       'Linke Hero-Spalte zeigt plakativ den Nutzen: Power Dialer, Live-KI im Call, Sparring-Arena, Lead Scoring – inkl. Proof-Strip & DSGVO-Hinweis. Mobile bekommt einen kompakten Pitch über dem Formular.',
       'Interessenten verstehen den Mehrwert des CRMs sofort beim ersten Aufruf.'
FROM v;