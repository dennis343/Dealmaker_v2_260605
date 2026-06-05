-- 1) Pipeline-Stage Defaults für Anruftyp + Standard-Skript
ALTER TABLE public.pipeline_stages
  ADD COLUMN IF NOT EXISTS default_call_type text,
  ADD COLUMN IF NOT EXISTS default_script_id uuid;

DO $$ BEGIN
  ALTER TABLE public.pipeline_stages
    ADD CONSTRAINT pipeline_stages_default_call_type_check
    CHECK (default_call_type IS NULL OR default_call_type IN ('opening','setting','closing','discovery','none'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.pipeline_stages
    ADD CONSTRAINT pipeline_stages_default_script_fk
    FOREIGN KEY (default_script_id) REFERENCES public.call_scripts(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2) call_scripts.script_type um 'opening' erweitern
ALTER TABLE public.call_scripts DROP CONSTRAINT IF EXISTS call_scripts_type_check;
ALTER TABLE public.call_scripts
  ADD CONSTRAINT call_scripts_type_check
  CHECK (script_type IN ('opening','setting','closing','discovery','custom'));

-- 3) Heuristisches Vorbelegen vorhandener Stages anhand ihres Namens
UPDATE public.pipeline_stages
   SET default_call_type = CASE
     WHEN lower(name) ~ '(opening|erstkontakt|outreach|cold|akquise|kalt)' THEN 'opening'
     WHEN lower(name) ~ '(setting|qualifizier|terminier|set|appointment)' THEN 'setting'
     WHEN lower(name) ~ '(closing|abschluss|verhandl|deal|won|gewonn)'   THEN 'closing'
     WHEN lower(name) ~ '(discovery|bedarf|analyse|erstgespr)'          THEN 'discovery'
     ELSE NULL
   END
 WHERE default_call_type IS NULL
   AND is_won_stage = false
   AND is_lost_stage = false;

-- 4) Versionsbump + Changelog
WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.461', now(), 'Vor jedem Call wird Anruftyp & Skript gewählt — Pipeline-Stages liefern den passenden Vorschlag')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature'::text, 'Skript-Auswahl vor jedem Call',
   'Vor dem Start eines Anrufs wählst du im neuen Anruf-Setup direkt Anruftyp (Opening/Setting/Closing/Discovery) und das gewünschte Live-Skript. Während des Calls läuft genau dieses Skript als Teleprompter mit.', 1),
  ('feature'::text, 'Pipeline-Stages liefern den richtigen Vorschlag',
   'Jede Pipeline-Phase bekommt einen Standard-Anruftyp und ein Standard-Skript. Wenn du einen Lead in der Phase „Setting" anrufst, ist dort sofort das Setting-Skript vorausgewählt — ändern geht trotzdem mit einem Klick.', 2),
  ('improvement'::text, 'Manuelle Kontakt-Anrufe fragen erst nach Call-Typ',
   'Beim Anruf eines Kontakts ohne aktiven Lead musst du jetzt zuerst entscheiden, welche Art von Call du führst. Dadurch passt die Live-Auswertung sofort zur Gesprächsphase.', 3)
) c(category, title, description, position);