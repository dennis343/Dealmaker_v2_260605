INSERT INTO public.app_versions (version, summary, released_at)
VALUES ('0.422', 'Phasen-Automationen, Timeline-Integration, E-Mail-Vorlagen-Editor', now())
ON CONFLICT (version) DO NOTHING;
WITH v AS (SELECT id FROM public.app_versions WHERE version = '0.422')
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position FROM v, (VALUES
  ('feature', 'Phasen-Automationen verfügbar', 'Im neuen Menüpunkt „Phasen-Automationen" lassen sich pro Pipeline-Phase E-Mail-Vorlagen, Aufgaben, Owner-Benachrichtigungen und Videocall-Links automatisch beim Phasenwechsel auslösen.', 1),
  ('feature', 'Automation-Events in der Lead-Timeline', 'Geplante, ausgeführte, übersprungene und fehlgeschlagene Automationen erscheinen jetzt direkt in der Aktivitäts-Timeline jedes Leads.', 2),
  ('feature', 'E-Mail-Vorlagen-Editor', 'Vorlagen mit Variablen wie {{lead.name}} oder {{video.meeting_url}} lassen sich jetzt direkt im CRM verwalten.', 3)
) AS c(category, title, description, position);