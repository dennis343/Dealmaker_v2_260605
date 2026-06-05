WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.490', now(), 'Skripte werden jetzt ausschließlich auf Organisationsebene angelegt — keine persönlichen Skripte mehr.')
  ON CONFLICT (version) DO UPDATE SET released_at = EXCLUDED.released_at
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, benefit, position)
SELECT v.id, 'improvement', 'Skripte ausschließlich auf Org-Ebene',
  'Live-Skripte und KI-Vorschläge werden ab sofort organisationsweit angelegt. Nur Admins können Skripte erstellen, bearbeiten oder löschen — alle Nutzer sehen und nutzen sie. Die Option „Mein Skript" wurde entfernt.',
  'Konsistente Skripte für alle im Team — kein Wildwuchs persönlicher Varianten.',
  0
FROM v;