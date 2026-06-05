CREATE TABLE IF NOT EXISTS public.call_scripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid,
  name text NOT NULL,
  script_type text NOT NULL DEFAULT 'custom',
  description text,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT call_scripts_type_check CHECK (script_type IN ('setting','closing','discovery','custom'))
);

CREATE INDEX IF NOT EXISTS idx_call_scripts_org_user ON public.call_scripts (organization_id, user_id);
CREATE INDEX IF NOT EXISTS idx_call_scripts_type   ON public.call_scripts (organization_id, script_type) WHERE is_active;

ALTER TABLE public.call_scripts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scripts_select" ON public.call_scripts;
CREATE POLICY "scripts_select" ON public.call_scripts FOR SELECT
  USING (
    public.is_org_member(organization_id)
    AND (user_id IS NULL OR user_id = auth.uid())
    AND is_active
  );

DROP POLICY IF EXISTS "scripts_insert" ON public.call_scripts;
CREATE POLICY "scripts_insert" ON public.call_scripts FOR INSERT
  WITH CHECK (
    public.is_org_member(organization_id)
    AND (
      user_id = auth.uid()
      OR (user_id IS NULL AND EXISTS (
        SELECT 1 FROM public.organization_members m
        JOIN public.roles r ON r.id = m.role_id
        WHERE m.user_id = auth.uid()
          AND m.organization_id = call_scripts.organization_id
          AND r.name = ANY (ARRAY['Super Admin','Admin'])
      ))
    )
  );

DROP POLICY IF EXISTS "scripts_update" ON public.call_scripts;
CREATE POLICY "scripts_update" ON public.call_scripts FOR UPDATE
  USING (
    public.is_org_member(organization_id)
    AND (
      user_id = auth.uid()
      OR (user_id IS NULL AND EXISTS (
        SELECT 1 FROM public.organization_members m
        JOIN public.roles r ON r.id = m.role_id
        WHERE m.user_id = auth.uid()
          AND m.organization_id = call_scripts.organization_id
          AND r.name = ANY (ARRAY['Super Admin','Admin'])
      ))
    )
  );

DROP POLICY IF EXISTS "scripts_delete" ON public.call_scripts;
CREATE POLICY "scripts_delete" ON public.call_scripts FOR DELETE
  USING (
    public.is_org_member(organization_id)
    AND (
      user_id = auth.uid()
      OR (user_id IS NULL AND EXISTS (
        SELECT 1 FROM public.organization_members m
        JOIN public.roles r ON r.id = m.role_id
        WHERE m.user_id = auth.uid()
          AND m.organization_id = call_scripts.organization_id
          AND r.name = ANY (ARRAY['Super Admin','Admin'])
      ))
    )
  );

DROP TRIGGER IF EXISTS trg_call_scripts_updated ON public.call_scripts;
CREATE TRIGGER trg_call_scripts_updated BEFORE UPDATE ON public.call_scripts
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

WITH v AS (
  INSERT INTO public.app_versions (version, released_at, summary)
  VALUES ('0.459', now(), 'Live-Skripte als Teleprompter mit Merge-Feldern und KI-Sektionswechsel')
  ON CONFLICT (version) DO UPDATE SET summary = EXCLUDED.summary
  RETURNING id
)
INSERT INTO public.changelog_entries (version_id, category, title, description, position)
SELECT v.id, c.category::changelog_category, c.title, c.description, c.position
FROM v, (VALUES
  ('feature'::text,    'Live-Skripte als Teleprompter',    'Setting- und Closing-Skripte laufen während des Calls auf dem Screen mit — persönlich pro Vertriebler oder als Org-Standard.', 1),
  ('feature'::text,    'Skript-Felder aus der Datenbank',  'Platzhalter wie {{first_name}}, {{employee_count}} oder {{debt_amount}} werden live aus Lead-/Custom-Feldern befüllt.', 2),
  ('feature'::text,    'KI-Sektionswechsel im Skript',     'Die Live-Analyse springt automatisch zur passenden Skript-Sektion, sobald das Gespräch dorthin wandert.', 3)
) c(category, title, description, position);