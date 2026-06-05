
-- Plan tier enum
DO $$ BEGIN
  CREATE TYPE public.plan_tier AS ENUM ('starter','pro','scale','enterprise');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.billing_cycle AS ENUM ('monthly','annual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.plan_change_status AS ENUM ('pending','approved','rejected','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Organization plan fields
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS current_plan public.plan_tier,
  ADD COLUMN IF NOT EXISTS billing_cycle public.billing_cycle,
  ADD COLUMN IF NOT EXISTS plan_started_at timestamptz;

-- Plan change requests table
CREATE TABLE IF NOT EXISTS public.plan_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL,
  current_plan public.plan_tier,
  current_billing_cycle public.billing_cycle,
  requested_plan public.plan_tier NOT NULL,
  requested_billing_cycle public.billing_cycle NOT NULL,
  change_kind text NOT NULL CHECK (change_kind IN ('upgrade','downgrade','billing_change','initial')),
  note text,
  status public.plan_change_status NOT NULL DEFAULT 'pending',
  processed_by uuid,
  processed_at timestamptz,
  admin_response text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pcr_org_status ON public.plan_change_requests(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_pcr_requested_by ON public.plan_change_requests(requested_by);

ALTER TABLE public.plan_change_requests ENABLE ROW LEVEL SECURITY;

-- Members of the org can view their org's requests
CREATE POLICY "members view own org plan requests"
  ON public.plan_change_requests FOR SELECT
  USING (public.is_org_member(organization_id));

-- Members can create a request for their own org as themselves
CREATE POLICY "members create plan requests"
  ON public.plan_change_requests FOR INSERT
  WITH CHECK (
    public.is_org_member(organization_id)
    AND requested_by = auth.uid()
  );

-- Requesters can cancel their own pending requests
CREATE POLICY "requester cancels own pending"
  ON public.plan_change_requests FOR UPDATE
  USING (requested_by = auth.uid() AND status = 'pending')
  WITH CHECK (requested_by = auth.uid() AND status IN ('pending','cancelled'));

-- Admins (manage_billing or all) can update/process requests
CREATE POLICY "admins manage plan requests"
  ON public.plan_change_requests FOR UPDATE
  USING (public.has_permission('manage_billing', organization_id) OR public.has_permission('all', organization_id))
  WITH CHECK (public.has_permission('manage_billing', organization_id) OR public.has_permission('all', organization_id));

CREATE TRIGGER trg_pcr_updated_at
  BEFORE UPDATE ON public.plan_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
