INSERT INTO changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature', 'Wizard: strikte Validierung', 'Name 2–60 Zeichen, Stages 2–12 eindeutig, KI-Prompt 20–4000 Zeichen, Feld-Keys mit a-z/0-9/_', 0
FROM app_versions v WHERE v.version='0.586'
ON CONFLICT DO NOTHING;

INSERT INTO changelog_entries(version_id, category, title, description, position)
SELECT v.id, 'feature', 'LogoUploader: Bild-Dimensions-Check', 'Mindestgröße 32×32 px, Warnung bei extremem Seitenverhältnis', 1
FROM app_versions v WHERE v.version='0.586'
ON CONFLICT DO NOTHING;