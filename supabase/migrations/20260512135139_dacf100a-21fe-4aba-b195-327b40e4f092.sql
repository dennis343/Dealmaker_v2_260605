
-- Update lock_demo_user_role to new shorter allowlist (no view_audit_logs)
CREATE OR REPLACE FUNCTION public.lock_demo_user_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  allowed jsonb := '["view_dashboard","view_all_leads","view_sensitive_fields","view_debt_amount","view_notes","demo_mode"]'::jsonb;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.name = 'Demo-User' THEN
    NEW.permissions := allowed;
    NEW.is_system_role := true;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.name = 'Demo-User' OR NEW.name = 'Demo-User' THEN
      IF OLD.name <> NEW.name THEN
        RAISE EXCEPTION 'Demo-User Rolle kann nicht umbenannt werden';
      END IF;
      IF NEW.permissions <> allowed THEN
        RAISE EXCEPTION 'Demo-User Permissions sind festgesetzt und können nicht erweitert werden';
      END IF;
      NEW.is_system_role := true;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$function$;

-- Same for seed function
CREATE OR REPLACE FUNCTION public.seed_demo_user_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.roles (organization_id, name, permissions)
  VALUES (NEW.id, 'Demo-User',
    '["view_dashboard","view_all_leads","view_sensitive_fields","view_debt_amount","view_notes","demo_mode"]'::jsonb)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$function$;

-- Update existing Demo-User roles (bypass trigger by disabling temporarily)
ALTER TABLE public.roles DISABLE TRIGGER USER;
UPDATE public.roles
SET permissions = '["view_dashboard","view_all_leads","view_sensitive_fields","view_debt_amount","view_notes","demo_mode"]'::jsonb
WHERE name = 'Demo-User';
ALTER TABLE public.roles ENABLE TRIGGER USER;
