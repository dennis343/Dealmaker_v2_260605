INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.447', now(), 'Schritt-für-Schritt-Anleitungen zum Verbinden von Placetel und iPhone direkt im Profil.')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'iPhone-Kopplung in 5 Schritten erklärt', 'Im Profil-Tab „Geräte" steht jetzt eine kurze, bebilderte Anleitung, wie das iPhone per QR-Code gekoppelt und als Web-App auf den Home-Bildschirm gelegt wird.', 'feature'::changelog_category
FROM public.app_versions WHERE version='0.447';

INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Placetel-Anleitung im Profil', 'Im Profil-Tab „Verbindungen" findest du jetzt eine klare Schritt-für-Schritt-Anleitung, wo du im Placetel-Portal Durchwahl und SIP-User findest und wie Click-to-Dial damit funktioniert.', 'feature'::changelog_category
FROM public.app_versions WHERE version='0.447';