INSERT INTO public.app_versions (version, summary, released_at) VALUES ('0.573', 'Score: höchste Stufe pro Feld + Einstufungs-Label', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category, 'Schulden-Score: nur höchste Stufe zählt', 'Bei Schwellenregeln (z. B. Schulden ≥5k/≥20k/≥50k) wird jetzt ausschließlich die höchste passende Regel pro Feld gewertet – kein Aufaddieren mehr. Bestehende Deals wurden neu berechnet.', 1
FROM public.app_versions v WHERE v.version = '0.573'
UNION ALL
SELECT v.id, 'improvement'::changelog_category, 'Score-Einstufung im Lead-Detail', 'Die Score-Begründung zeigt jetzt eine qualitative Einstufung: besonders erfolgversprechend (≥80), erfolgversprechend (≥50), bedingt (≥25), wenig (<25) – inkl. Handlungsempfehlung.', 2
FROM public.app_versions v WHERE v.version = '0.573';