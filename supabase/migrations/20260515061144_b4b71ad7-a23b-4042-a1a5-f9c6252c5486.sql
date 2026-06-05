INSERT INTO app_versions(version, summary, released_at) VALUES ('0.598','Live Call Intelligence nutzt zentrale KI-Provider-Auflösung', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO changelog_entries(version_id, title, description, category)
SELECT id, 'Live Call Intelligence: zentrale KI-Provider-Auflösung',
'live-call-intelligence nutzt jetzt resolveModuleEndpoint aus _shared/aiProvider — Personal/Org/System-Key-Hierarchie und Mode-gesteuerte Modellwahl auch im Live-Coach. Timeout/Retry/Fallback bleibt latenzoptimiert. ai_usage_log um error_code erweitert.',
'improvement'::changelog_category
FROM app_versions WHERE version='0.598'
AND NOT EXISTS (SELECT 1 FROM changelog_entries c JOIN app_versions v ON v.id=c.version_id WHERE v.version='0.598');