
-- Backfill missing changelog versions for accurate history
INSERT INTO public.app_versions (version, summary, released_at) VALUES
  ('0.310', 'Self-Service Passwort-Reset', '2026-05-07 14:14:00+00'),
  ('0.312', 'Lead-Bearbeitung, klickbare Lead-Karten & Power Dialer', '2026-05-07 14:24:00+00'),
  ('0.313', 'Modernisierte Calendly-Integration (PAT/OAuth + Auto-Webhook)', '2026-05-07 14:32:00+00')
ON CONFLICT DO NOTHING;

-- 0.310 entries
WITH v AS (SELECT id FROM public.app_versions WHERE version='0.310')
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c, t, d, p FROM v, (VALUES
  ('feature'::changelog_category, 'Passwort vergessen', 'Login-Seite verlinkt einen sicheren Reset-Flow per E-Mail-Magic-Link.', 1),
  ('feature'::changelog_category, 'Passwort zurücksetzen', 'Eigene Seite zum Setzen eines neuen Passworts inklusive Validierung und automatischem Login.', 2),
  ('security'::changelog_category, 'Token-basierter Reset', 'Reset-Tokens kommen ausschließlich von Supabase Auth, kein Passwort-Versand per E-Mail.', 3)
) AS x(c,t,d,p)
ON CONFLICT DO NOTHING;

-- 0.312 entries
WITH v AS (SELECT id FROM public.app_versions WHERE version='0.312')
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c, t, d, p FROM v, (VALUES
  ('feature'::changelog_category, 'Lead-Bearbeitung', 'Eingetragene Leads lassen sich jetzt direkt aus Übersicht und Detailseite über einen Edit-Dialog ändern.', 1),
  ('feature'::changelog_category, 'Klickbare Lead-Karten', 'Leads in der Übersicht öffnen die vollständige Lead-Karte; Inline-Anruf bleibt verfügbar.', 2),
  ('feature'::changelog_category, 'Direkt-Anruf', 'Neuer CallButton aus Übersicht und Lead-Karte mit automatischer Aktivitätserfassung.', 3),
  ('feature'::changelog_category, 'Power Dialer', 'Eigene Route zum sequenziellen Abarbeiten der nächsten priorisierten Leads.', 4),
  ('improvement'::changelog_category, 'Scoring-Regeln editierbar', 'Einzelne Regeln im Lead-Scoring sind jetzt vollständig bearbeit- und löschbar.', 5)
) AS x(c,t,d,p)
ON CONFLICT DO NOTHING;

-- 0.313 entries
WITH v AS (SELECT id FROM public.app_versions WHERE version='0.313')
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c, t, d, p FROM v, (VALUES
  ('feature'::changelog_category, 'Calendly API v2', 'Komplett neue Calendly-Anbindung über die offizielle API v2 statt veralteter Snippet-Integration.', 1),
  ('feature'::changelog_category, 'PAT & OAuth 2.0', 'Beide Authentifizierungswege werden parallel angeboten – Personal Access Token für Single-Org, OAuth für Mandanten-Setups.', 2),
  ('feature'::changelog_category, 'Automatische Webhook-Registrierung', 'Webhook-Endpunkte werden per Knopfdruck via Calendly-API registriert, inkl. Signing-Key-Speicherung.', 3),
  ('security'::changelog_category, 'Pro-Org Signaturprüfung', 'HMAC-Validierung nutzt jetzt den pro Organisation gespeicherten Signing Key.', 4),
  ('improvement'::changelog_category, 'Calendly-Activity-Log', 'Admin-Dashboard zeigt die letzten 15 Events inkl. Match-Status.', 5)
) AS x(c,t,d,p)
ON CONFLICT DO NOTHING;
