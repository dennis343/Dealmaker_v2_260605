INSERT INTO app_versions (version, released_at, summary)
VALUES ('0.648', now(), 'E-Mail-Benachrichtigung bei Trainingsplan-Zuweisung durch Coach')
ON CONFLICT (version) DO NOTHING;

INSERT INTO changelog_entries (version_id, category, title, description)
SELECT id, 'feature'::changelog_category,
       'E-Mail-Benachrichtigung bei Trainingsplan-Zuweisung',
       'Empfänger:innen erhalten automatisch eine App-Mail mit Top-Potentialen, Coach-Notiz und Direktlink zum Drill-Modul, sobald ein Coach einen Trainingsplan zuweist. Versand ist fire-and-forget — schlägt die Mail fehl, bleibt die Zuweisung bestehen.'
FROM app_versions WHERE version = '0.648';