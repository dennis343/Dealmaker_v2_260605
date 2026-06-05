WITH v AS (
  INSERT INTO public.app_versions(version, summary, headline)
  VALUES ('0.692','Sicherheitsfixes: Self-Privilege-Escalation in Mitgliederverwaltung blockiert, Realtime-Zugriff fuer Team-Leads korrigiert.','Sicherheitsfixes')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT v.id, c.category, c.title, c.description, c.position
FROM v, (VALUES
  ('security'::changelog_category,'Self-Privilege-Escalation verhindert','Mitglieder mit manage_users-Recht koennen ihre eigene Rolle nicht mehr selbst hochstufen.',1),
  ('fix'::changelog_category,'Realtime fuer Team-Leads repariert','tel-call-/call:-Topics waren wegen vertauschter Argumente fuer Team-Leads gesperrt — jetzt korrekt.',2)
) AS c(category,title,description,position);