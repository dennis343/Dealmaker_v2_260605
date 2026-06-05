INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.446', now(), 'Klartext-Beschreibung aller Rollen mit Darf/Darf-nicht-Liste in der Nutzerverwaltung.')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Rollen-Übersicht in der Nutzerverwaltung', 'Aufklappbare Rollen-Übersicht zeigt zu jeder Rolle, was sie darf und bewusst nicht darf. In der Tabelle gibt ein Info-Icon eine Kurzfassung zur aktuellen Rolle.', 'feature'::changelog_category
FROM public.app_versions WHERE version='0.446';