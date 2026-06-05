ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO public.app_versions (version, released_at, summary) VALUES ('0.445', now(), 'Folgetermine aus Anruf-Zusammenfassung als Aufgabe übernehmen, Notiz-Layout aufgeräumt.') ON CONFLICT (version) DO NOTHING;

INSERT INTO public.changelog_entries (version_id, title, description, category) 
SELECT id, 'Folgetermine als Aufgabe übernehmen', 'KI erkennt Folgetermine im Anruf und stellt einen Übernahmeknopf bereit, der den Termin als Aufgabe in die persönliche Wiedervorlage stellt – mit korrektem Fallbezug.', 'feature'::changelog_category FROM public.app_versions WHERE version='0.445';

INSERT INTO public.changelog_entries (version_id, title, description, category)
SELECT id, 'Notiz-Layout aufgeräumt', 'Lange KPI-Zeilen brechen sauber um, technische Snapshot-Zähler ausgeblendet.', 'improvement'::changelog_category FROM public.app_versions WHERE version='0.445';