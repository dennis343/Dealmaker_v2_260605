WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.448', now(), 'Permissions-Matrix pro Rolle + Bestätigungsdialog bei Rollenänderung')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, x.category::changelog_category, x.title, x.description, x.position
FROM v, (VALUES
  ('feature','Permissions-Matrix pro Rolle','In der Rollen-Übersicht gibt es jetzt einen zweiten Tab "Permissions-Matrix" mit einer vollständigen Tabelle aller Berechtigungen je Rolle (✓ darf / ✕ darf nicht).',1),
  ('feature','Bestätigungsdialog bei Rollenänderung','Beim Ändern der Rolle eines Nutzers erscheint ein Dialog, der klar zeigt, welche Berechtigungen der Nutzer dadurch erhält und welche er verliert. Erst nach Bestätigung wird die Änderung übernommen.',2)
) AS x(category, title, description, position);