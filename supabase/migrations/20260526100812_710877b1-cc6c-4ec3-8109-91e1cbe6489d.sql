
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.655', now(), 'Lead-Inhaber-Zuweisung repariert & Pipeline-Filter nach Inhaber')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category, 'Mitarbeiter wieder zuweisbar',
       'Owner-Dropdown im Lead-Detail lädt jetzt zuverlässig alle aktiven Org-Mitglieder.', 0
FROM v
UNION ALL
SELECT v.id, 'improvement'::changelog_category, 'Pipeline-Filter nach Inhaber',
       'Im Pipeline-Header lässt sich jetzt nach Inhaber filtern: Alle / Nur meine / Nicht zugewiesen / einzelne Kolleg:innen.', 1
FROM v;

UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'v0.655: Owner-Dropdown lädt jetzt alle aktiven Mitglieder korrekt. Bitte erneut prüfen.',
    updated_at = now()
WHERE id = '82935e7e-facc-4fc4-b2fc-7c0edd315333';

UPDATE public.feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'v0.655: Pipeline hat jetzt einen Inhaber-Filter im Header. Owner-Auswahl im Lead-Detail funktioniert ebenfalls wieder.',
    updated_at = now()
WHERE title ILIKE '%Leads zuweisen%';
