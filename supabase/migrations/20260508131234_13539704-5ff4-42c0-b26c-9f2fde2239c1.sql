
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT id, 'improvement', 'Rollennamen auf Deutsch', 'Rollen umbenannt: Kundenbetreuung, Compliance-Prüfer, Vertriebsleiter, Betrachter. Admin, Super Admin, Setter, Closer und Backoffice bleiben unverändert.', 0
FROM public.app_versions WHERE version = '0.335';
