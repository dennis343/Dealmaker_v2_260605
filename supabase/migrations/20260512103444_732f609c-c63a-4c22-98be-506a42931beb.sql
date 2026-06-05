
CREATE TABLE IF NOT EXISTS public.call_script_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  script_id uuid NOT NULL REFERENCES public.call_scripts(id) ON DELETE CASCADE,
  role_id uuid REFERENCES public.roles(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  CONSTRAINT csa_target_chk CHECK ((role_id IS NOT NULL) <> (user_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS csa_uq_role ON public.call_script_assignments(script_id, role_id) WHERE role_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS csa_uq_user ON public.call_script_assignments(script_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS csa_script ON public.call_script_assignments(script_id);
CREATE INDEX IF NOT EXISTS csa_org ON public.call_script_assignments(organization_id);

ALTER TABLE public.call_script_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "csa_select" ON public.call_script_assignments;
CREATE POLICY "csa_select" ON public.call_script_assignments FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.organization_members m
    WHERE m.user_id = auth.uid() AND m.organization_id = call_script_assignments.organization_id
  ));

DROP POLICY IF EXISTS "csa_admin_write" ON public.call_script_assignments;
CREATE POLICY "csa_admin_write" ON public.call_script_assignments FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = auth.uid()
      AND m.organization_id = call_script_assignments.organization_id
      AND r.name IN ('Super Admin', 'Admin')
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = auth.uid()
      AND m.organization_id = call_script_assignments.organization_id
      AND r.name IN ('Super Admin', 'Admin')
  ));

-- Helper: Hat aktueller User Zugriff auf Skript? (Wenn keine Zuweisungen existieren -> alle dürfen.)
CREATE OR REPLACE FUNCTION public.user_can_use_script(_script_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    NOT EXISTS (SELECT 1 FROM public.call_script_assignments WHERE script_id = _script_id)
    OR EXISTS (
      SELECT 1
      FROM public.call_script_assignments a
      JOIN public.organization_members m
        ON m.user_id = auth.uid()
       AND m.organization_id = a.organization_id
      WHERE a.script_id = _script_id
        AND (a.user_id = auth.uid() OR a.role_id = m.role_id)
    );
$$;

REVOKE ALL ON FUNCTION public.user_can_use_script(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.user_can_use_script(uuid) TO authenticated;
