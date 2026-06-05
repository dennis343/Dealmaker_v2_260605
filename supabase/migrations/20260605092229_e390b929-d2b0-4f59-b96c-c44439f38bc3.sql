CREATE TABLE IF NOT EXISTS public.mfa_policy_probe (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.mfa_policy_probe TO authenticated;
GRANT ALL ON public.mfa_policy_probe TO service_role;

ALTER TABLE public.mfa_policy_probe ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mfa_probe_owner_select" ON public.mfa_policy_probe;
CREATE POLICY "mfa_probe_owner_select"
  ON public.mfa_policy_probe
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "mfa_probe_owner_insert" ON public.mfa_policy_probe;
CREATE POLICY "mfa_probe_owner_insert"
  ON public.mfa_policy_probe
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- RESTRICTIVE policy: applies on TOP of permissive policies (AND-combined).
-- Forces every access to come from an AAL2 (MFA-verified) session.
DROP POLICY IF EXISTS "mfa_probe_require_aal2" ON public.mfa_policy_probe;
CREATE POLICY "mfa_probe_require_aal2"
  ON public.mfa_policy_probe
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING ((auth.jwt() ->> 'aal') = 'aal2')
  WITH CHECK ((auth.jwt() ->> 'aal') = 'aal2');