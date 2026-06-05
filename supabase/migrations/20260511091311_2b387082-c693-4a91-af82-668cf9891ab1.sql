
INSERT INTO public.app_versions(version, released_at, summary)
VALUES ('0.433', now(), 'Bulk-Trigger: Phasen-Automationen für Mehrfachauswahl in der Pipeline.')
ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary;
INSERT INTO public.changelog_entries(version_id, category, title, description, position)
SELECT id, 'feature', 'Bulk-Automation in der Pipeline',
 'In der Pipeline können mehrere Leads ausgewählt und eine passende Phasen-Automation in einem Schritt für die ganze Auswahl ausgelöst werden. Pro Stage werden nur passende Automationen angeboten und es wird ausgewertet, wie viele ausgeführt, übersprungen, verschoben oder fehlgeschlagen sind.', 1
FROM public.app_versions WHERE version='0.433'
ON CONFLICT DO NOTHING;
