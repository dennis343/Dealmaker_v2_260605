INSERT INTO public.app_versions (version, summary, released_at) VALUES ('0.484', 'Produkt-Tour: Mobile-Optimierung', now()) ON CONFLICT (version) DO NOTHING;
INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Mobile-Optimierung der Produkt-Tour',
'Die Onboarding-Tour erscheint auf Mobilgeräten als Bottom-Sheet mit Drag-Handle, Safe-Area-Padding, vollflächigen Tap-Targets, gestapeltem Footer und Slide-from-bottom-Animation. Auf Desktop bleibt das klassische zentrierte Modal erhalten.',
'improvement'
FROM public.app_versions WHERE version='0.484';