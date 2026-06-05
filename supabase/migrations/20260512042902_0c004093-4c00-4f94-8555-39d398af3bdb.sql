INSERT INTO public.app_versions (version, summary, released_at) VALUES ('0.485', 'Handbuch & FAQ aktualisiert', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Handbuch um neue Funktionen erweitert',
'Onboarding-Checkliste hat jetzt 7 Schritte (inkl. Video-Dienst und Produkt-Tour). Funktionsübersicht ergänzt um Phasen-Automationen, Geräte, Video-Dienste, Audit-Log, Blockierte Anrufe, Performance-Monitor, Feedback-Übersicht, Tarif & Sicherheit. FAQ erweitert um Audit-Log, Performance-Monitor, Geräte-Pairing, Video-Integrationen und Produkt-Tour.',
'improvement'
FROM public.app_versions WHERE version='0.485';