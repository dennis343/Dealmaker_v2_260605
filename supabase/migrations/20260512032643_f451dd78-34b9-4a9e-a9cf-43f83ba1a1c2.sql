ALTER TABLE public.telephony_integrations
  ADD COLUMN IF NOT EXISTS central_from_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS central_from_number text,
  ADD COLUMN IF NOT EXISTS central_from_label text,
  ADD COLUMN IF NOT EXISTS central_from_caller_id text,
  ADD COLUMN IF NOT EXISTS central_from_allow_user_override boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.get_org_central_from_number()
RETURNS TABLE (
  organization_id uuid,
  provider text,
  is_active boolean,
  central_from_enabled boolean,
  central_from_number text,
  central_from_label text,
  central_from_allow_user_override boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.organization_id,
         t.provider,
         t.is_active,
         t.central_from_enabled,
         t.central_from_number,
         t.central_from_label,
         t.central_from_allow_user_override
  FROM public.telephony_integrations t
  WHERE t.organization_id = public.current_org_id();
$$;

REVOKE ALL ON FUNCTION public.get_org_central_from_number() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_org_central_from_number() TO authenticated;