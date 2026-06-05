INSERT INTO public.app_versions (version, summary) VALUES ('0.311', 'Phase 8: E-Mail-Benachrichtigungen über Lovable Emails');
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'feature', 'E-Mail-Benachrichtigungen', 'Lead-Zuweisung, Task-Erinnerung, Calendly und Won/Lost werden jetzt zusätzlich per E-Mail an den jeweiligen Mitarbeiter geschickt. Inkl. Suppression-Liste und One-Click-Unsubscribe.'
FROM public.app_versions WHERE version = '0.311';