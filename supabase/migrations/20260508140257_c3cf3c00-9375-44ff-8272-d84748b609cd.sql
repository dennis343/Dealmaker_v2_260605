ALTER TABLE public.recording_policies ALTER COLUMN mode SET DEFAULT 'required'::recording_mode;

INSERT INTO public.recording_policies (organization_id, lead_source_id, pipeline_id, mode, consent_required_for_analysis)
SELECT o.id, NULL, NULL, 'required'::recording_mode, true
FROM public.organizations o
WHERE NOT EXISTS (
  SELECT 1 FROM public.recording_policies rp
  WHERE rp.organization_id = o.id
    AND rp.lead_source_id IS NULL
    AND rp.pipeline_id IS NULL
);

CREATE OR REPLACE FUNCTION public.create_default_recording_policy()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.recording_policies (organization_id, lead_source_id, pipeline_id, mode, consent_required_for_analysis)
  VALUES (NEW.id, NULL, NULL, 'required'::recording_mode, true)
  ON CONFLICT (organization_id, lead_source_id, pipeline_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_org_default_recording_policy ON public.organizations;
CREATE TRIGGER trg_org_default_recording_policy
AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.create_default_recording_policy();

WITH v AS (
  INSERT INTO public.app_versions (version, summary)
  VALUES ('0.340', 'Aufnahme standardmäßig aktiv (Pflicht), Admin-Eintrag für Aufnahme-Regeln wieder sichtbar')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'fix'::changelog_category, 'Call Intelligence: Aufnahme standardmäßig aktiv',
       'Für jede Organisation wird automatisch eine Standard-Regel mit Aufnahme = Pflicht angelegt. Bestehende Organisationen ohne Regel werden nachgezogen.', 0
FROM v
UNION ALL
SELECT v.id, 'improvement'::changelog_category, 'Admin-Bereich: Aufnahme-Regeln wieder im Menü',
       'Eigener Eintrag „Call Intelligence – Aufnahme-Regeln" im Cluster „Daten & Logik" zum Verwalten der Aufnahme- und Einwilligungs-Regeln.', 1
FROM v;
