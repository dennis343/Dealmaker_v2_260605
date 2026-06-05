INSERT INTO public.app_versions (version, summary, released_at) VALUES ('0.483', 'Produkt-Tour für neue Funktionen', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Neu: Mehrstufige Produkt-Tour beim Login',
'Bestehende User sehen einmalig eine Tour mit den wichtigsten Produktiv-Funktionen (Power-Dialer, Telefonie-Admin, Audit-Log, Performance-Monitor, Hilfe). Status pro User in user_feature_tours, abbrechbar oder Schritt-für-Schritt durchklickbar.',
'feature'
FROM public.app_versions WHERE version='0.483';