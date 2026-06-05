
INSERT INTO app_versions (version, released_at, summary)
VALUES ('0.657', now(), 'Live-Coach: Hook-Reihenfolge-Fehler beim Erst-Aufruf behoben (React #310).')
ON CONFLICT (version) DO NOTHING;

INSERT INTO changelog_entries (version_id, category, title, description)
SELECT id, 'fix', 'Live-Coach: Erst-Aufruf eines Falls schlug fehl (React #310)',
'useMemo stand in der Call-Intelligence-Seite nach einem bedingten Return. Wenn die Permission noch nicht geladen war, wechselte die Hook-Anzahl zwischen Renders → React Error #310. useMemo läuft jetzt vor dem Permission-Guard.'
FROM app_versions WHERE version = '0.657';

UPDATE feedback_items
SET status = 'awaiting_user_check',
    admin_response = 'Behoben in v0.657: useMemo lag in admin/call-intelligence nach dem Permission-Return. Sobald die Berechtigung asynchron geladen wurde, änderte sich die Hook-Anzahl zwischen Renders → React #310. useMemo wurde vor den Guard gezogen. Bitte erneut testen.',
    updated_at = now()
WHERE id = '5140f713-834b-4449-a939-e0d90eaadbdc';
