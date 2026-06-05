-- 1) Demo-User Rolle für jede bestehende Organisation
INSERT INTO public.roles (organization_id, name, permissions)
SELECT o.id, 'Demo-User',
  '["view_dashboard","view_all_leads","view_sensitive_fields","view_debt_amount","view_notes","view_audit_logs","demo_mode"]'::jsonb
FROM public.organizations o
WHERE NOT EXISTS (
  SELECT 1 FROM public.roles r
  WHERE r.organization_id = o.id AND r.name = 'Demo-User'
);

-- 2) Trigger: bei neuer Organisation Rolle automatisch seeden
CREATE OR REPLACE FUNCTION public.seed_demo_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.roles (organization_id, name, permissions)
  VALUES (NEW.id, 'Demo-User',
    '["view_dashboard","view_all_leads","view_sensitive_fields","view_debt_amount","view_notes","view_audit_logs","demo_mode"]'::jsonb)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_seed_demo_user_role ON public.organizations;
CREATE TRIGGER trg_seed_demo_user_role
AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.seed_demo_user_role();