WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.456', now(), 'Sales Playbook Standard (Kreuter & Baulig) + Build-Fix')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'fix'::changelog_category, 'Sales Playbook Standard aktiv', 'Standard-Playbook von Dirk Kreuter und den Baulig Brüdern ist freigeschaltet (Einwandbehandlung & Abschluss-Formulierungen). Build-Fehler im Live-Coaching-Feedback behoben.' FROM v;