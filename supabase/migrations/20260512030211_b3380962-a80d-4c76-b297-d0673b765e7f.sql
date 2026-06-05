CREATE TABLE IF NOT EXISTS public.call_script_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  script_id uuid NOT NULL REFERENCES public.call_scripts(id) ON DELETE CASCADE,
  version_no int NOT NULL,
  name text NOT NULL,
  description text,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  change_note text,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft','pending_review','published','archived')),
  created_by uuid,
  published_at timestamptz,
  published_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (script_id, version_no)
);
CREATE INDEX IF NOT EXISTS idx_csv_script ON public.call_script_versions(script_id, version_no DESC);

ALTER TABLE public.call_scripts
  ADD COLUMN IF NOT EXISTS current_version_no int NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS published_version_no int;

ALTER TABLE public.call_script_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "csv_select" ON public.call_script_versions;
CREATE POLICY "csv_select" ON public.call_script_versions FOR SELECT
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "csv_insert" ON public.call_script_versions;
CREATE POLICY "csv_insert" ON public.call_script_versions FOR INSERT
  WITH CHECK (
    public.is_org_member(organization_id) AND EXISTS (
      SELECT 1 FROM public.call_scripts s
      WHERE s.id = script_id
        AND s.organization_id = call_script_versions.organization_id
        AND (
          s.user_id = auth.uid()
          OR (s.user_id IS NULL AND EXISTS (
            SELECT 1 FROM public.organization_members m
            JOIN public.roles r ON r.id = m.role_id
            WHERE m.user_id = auth.uid()
              AND m.organization_id = call_script_versions.organization_id
              AND r.name = ANY(ARRAY['Super Admin','Admin'])
          ))
        )
    )
  );

DROP POLICY IF EXISTS "csv_update" ON public.call_script_versions;
CREATE POLICY "csv_update" ON public.call_script_versions FOR UPDATE
  USING (
    public.is_org_member(organization_id) AND EXISTS (
      SELECT 1 FROM public.call_scripts s
      WHERE s.id = script_id
        AND (
          s.user_id = auth.uid()
          OR (s.user_id IS NULL AND EXISTS (
            SELECT 1 FROM public.organization_members m
            JOIN public.roles r ON r.id = m.role_id
            WHERE m.user_id = auth.uid()
              AND m.organization_id = call_script_versions.organization_id
              AND r.name = ANY(ARRAY['Super Admin','Admin'])
          ))
        )
    )
  );

INSERT INTO public.call_script_versions (organization_id, script_id, version_no, name, description, sections, change_note, status, created_by, published_at, published_by)
SELECT s.organization_id, s.id, 1, s.name, s.description, s.sections, 'Initiale Version', 'published', s.created_by, now(), s.created_by
FROM public.call_scripts s
WHERE NOT EXISTS (SELECT 1 FROM public.call_script_versions v WHERE v.script_id = s.id);

UPDATE public.call_scripts SET published_version_no = 1, current_version_no = 1
WHERE published_version_no IS NULL;

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.464', now(), 'Skript-Versionierung & Freigabe-Workflow')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, 'feature'::changelog_category, t.title, t.description, t.pos
FROM v, (VALUES
  ('Skript-Versionsverlauf', 'Jede Skript-Aktualisierung wird als eigene Version mit Änderungsnotiz, Veröffentlichungs-Zeitstempel und Status (Entwurf/Veröffentlicht/Archiviert) gespeichert.', 0),
  ('Rollback auf frühere Version', 'Per Klick lässt sich jede frühere Version eines Skripts als neue veröffentlichte Version zurückrollen — der Verlauf bleibt vollständig erhalten.', 1),
  ('Freigabe-Workflow für Org-Skripte', 'Org-weite Skripte können als Entwurf gespeichert und erst nach Admin-Freigabe in den Live-Calls aktiv geschaltet werden.', 2)
) AS t(title, description, pos);