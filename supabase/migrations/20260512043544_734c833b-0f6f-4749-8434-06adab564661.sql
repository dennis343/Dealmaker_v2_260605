INSERT INTO public.app_versions (version, released_at, summary)
VALUES ('0.486', now(), 'Spotlight-Tour, Tour-Reset im Profil, Mobile-Polish Admin-Pages, Security-Linter dokumentiert')
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, x.category::public.changelog_category, x.title, x.description, x.position
FROM public.app_versions v,
LATERAL (VALUES
  ('feature'::text, 'Spotlight-Highlight in der Produkt-Tour', 'Die Produkt-Tour markiert jetzt das jeweils relevante Element in der Seitenleiste (Power-Dialer, Administration, Profil) mit einem echten Spotlight-Overlay statt nur ein zentrales Modal zu zeigen.', 1),
  ('feature', 'Tour erneut starten im Profil', 'Im Profil-Header gibt es einen Button „Tour erneut starten" – nützlich nach Updates oder zum Onboarding neuer Geräte.', 2),
  ('improvement', 'Mobile-Polish für Performance-Monitor & blockierte Anrufe', 'Die Admin-Seiten /admin/perf und /admin/call-blocks zeigen ihre Tabellen auf dem Smartphone als kompakte Kartenliste statt seitlich scrollender Tabelle.', 3),
  ('security', 'Security-Linter abgearbeitet', '21 Linter-Warnungen zu SECURITY DEFINER-Funktionen wurden geprüft und in der Security-Memory dokumentiert. Alle sind notwendig (RLS-Helper, org-scoped RPCs) und werden bewusst akzeptiert.', 4)
) AS x(category, title, description, position)
WHERE v.version = '0.486';