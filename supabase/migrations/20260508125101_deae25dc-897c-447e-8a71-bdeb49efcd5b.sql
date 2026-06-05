INSERT INTO public.app_versions(version, summary) VALUES ('0.332', 'Google-OAuth Login mit Warteliste für neue Nutzer.') ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries(version_id, category, title, description)
SELECT id, 'feature', 'Login per Google + Warteliste',
  'Nutzer können sich jetzt per Google-Konto anmelden (über Lovable Cloud verwaltet, kein zusätzliches Setup nötig). Neue Nutzer ohne Freigabe landen automatisch auf einer Warteliste (Status "pending" in der Nutzerverwaltung) und sehen nur einen Hinweis-Bildschirm — Zugang gibt es erst, wenn ein Admin in Admin → Nutzer eine Rolle zuweist und den Status auf "active" setzt.'
FROM public.app_versions WHERE version='0.332';