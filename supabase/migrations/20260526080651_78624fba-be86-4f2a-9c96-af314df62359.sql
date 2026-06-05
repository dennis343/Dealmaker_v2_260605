INSERT INTO public.app_versions (version, released_at, summary) VALUES ('0.653', now(), 'Sticky Aktionen-Spalte in der Leads-Tabelle') ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, category, title, description)
SELECT id, 'fix'::changelog_category, 'Aktionen-Spalte in Leads-Tabelle sichtbar', 'Anrufen- und Bearbeiten-Buttons bleiben jetzt auch bei schmaler Ansicht durch echte Sticky-Spalte (border-separate, z-Index, Mindestbreite) immer am rechten Rand sichtbar.'
FROM public.app_versions WHERE version = '0.653';