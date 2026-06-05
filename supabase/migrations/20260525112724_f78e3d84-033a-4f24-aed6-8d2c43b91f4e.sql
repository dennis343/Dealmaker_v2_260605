CREATE TABLE public.assigned_drill_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  assigned_by uuid NOT NULL,
  assigned_to uuid NOT NULL,
  seed_ids uuid[] NOT NULL DEFAULT '{}',
  potentiale jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','started','completed','dismissed')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_adp_assigned_to ON public.assigned_drill_plans (assigned_to, status);
CREATE INDEX idx_adp_org ON public.assigned_drill_plans (organization_id);

ALTER TABLE public.assigned_drill_plans ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_org_coach(_user_id uuid, _org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = _user_id
      AND m.organization_id = _org_id
      AND m.status = 'active'
      AND r.name IN ('Super Admin','Admin','Sales Manager')
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_org_coach(uuid, uuid) FROM anon;

CREATE POLICY "adp_select_self_or_coach"
ON public.assigned_drill_plans FOR SELECT
TO authenticated
USING (
  assigned_to = auth.uid()
  OR public.is_org_coach(auth.uid(), organization_id)
);

CREATE POLICY "adp_insert_coach"
ON public.assigned_drill_plans FOR INSERT
TO authenticated
WITH CHECK (
  public.is_org_coach(auth.uid(), organization_id)
  AND assigned_by = auth.uid()
);

CREATE POLICY "adp_update_self_or_coach"
ON public.assigned_drill_plans FOR UPDATE
TO authenticated
USING (
  assigned_to = auth.uid()
  OR public.is_org_coach(auth.uid(), organization_id)
)
WITH CHECK (
  assigned_to = auth.uid()
  OR public.is_org_coach(auth.uid(), organization_id)
);

CREATE POLICY "adp_delete_coach"
ON public.assigned_drill_plans FOR DELETE
TO authenticated
USING (public.is_org_coach(auth.uid(), organization_id));

CREATE TRIGGER trg_adp_updated_at
BEFORE UPDATE ON public.assigned_drill_plans
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();