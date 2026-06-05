INSERT INTO app_versions(version, summary, released_at) VALUES ('0.599','KI-Modul: Key-Validierung & Fehler-Tracking', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO changelog_entries(version_id, title, description, category)
SELECT id, 'KI-Keys validieren & Fehler im Nutzungs-Log',
'Neu: validateOrgApiKey / validateMyApiKey prüfen hinterlegte Schlüssel direkt beim Anbieter (OpenAI/Anthropic/Mistral) und aktualisieren is_valid + last_checked. callModuleAi schreibt jetzt error_code in ai_usage_log, sodass fehlgeschlagene Aufrufe in Kosten-/Nutzungs-Reports sichtbar werden.',
'improvement'::changelog_category
FROM app_versions WHERE version='0.599'
AND NOT EXISTS (SELECT 1 FROM changelog_entries c JOIN app_versions v ON v.id=c.version_id WHERE v.version='0.599');