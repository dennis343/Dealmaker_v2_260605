-- ============================================================
-- Payment plans + installments per deal
-- ============================================================

DO $$ BEGIN
  CREATE TYPE public.payment_plan_type AS ENUM (
    'full_on_signature',         -- Vollzahlung bei Vertragsunterschrift
    'full_on_funding_decision',  -- Vollzahlung bei Fördermittelbescheid
    'installments',              -- Ratenzahlung
    'custom'                     -- Frei definierte Termine
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_funding_source AS ENUM (
    'self_pay',       -- Eigenleistung (Kunde zahlt selbst)
    'funding_grant',  -- Fördermittel (z. B. AVGS, BAFA, Bildungsgutschein)
    'mixed'           -- Gemischt
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_plan_status AS ENUM (
    'draft', 'active', 'completed', 'canceled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_installment_status AS ENUM (
    'scheduled', 'invoiced', 'paid', 'overdue', 'canceled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ------------------------------------------------------------
-- deal_payment_plans
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deal_payment_plans (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id         uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_type       public.payment_plan_type NOT NULL DEFAULT 'full_on_signature',
  funding_source  public.payment_funding_source NOT NULL DEFAULT 'self_pay',
  status          public.payment_plan_status NOT NULL DEFAULT 'active',
  total_amount    numeric(12,2) NOT NULL DEFAULT 0,
  currency        text NOT NULL DEFAULT 'EUR',
  -- Trigger / Auslöser
  trigger_event   text,           -- z. B. 'contract_signed' | 'funding_approved' | 'manual'
  trigger_date    date,           -- Datum von Unterschrift / Bescheid
  -- Freitext
  notes           text,
  created_by      uuid REFERENCES auth.users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS deal_payment_plans_deal_idx ON public.deal_payment_plans (deal_id);
CREATE INDEX IF NOT EXISTS deal_payment_plans_org_idx  ON public.deal_payment_plans (organization_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_payment_plans TO authenticated;
GRANT ALL ON public.deal_payment_plans TO service_role;

ALTER TABLE public.deal_payment_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "dpp_select" ON public.deal_payment_plans
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

CREATE POLICY "dpp_insert" ON public.deal_payment_plans
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  );

CREATE POLICY "dpp_update" ON public.deal_payment_plans
  FOR UPDATE TO authenticated
  USING (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  )
  WITH CHECK (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  );

CREATE POLICY "dpp_delete" ON public.deal_payment_plans
  FOR DELETE TO authenticated
  USING (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  );

-- Demo-User: nur lesen
CREATE POLICY "dpp_demo_no_write_ins" ON public.deal_payment_plans
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_demo_user(auth.uid()));
CREATE POLICY "dpp_demo_no_write_upd" ON public.deal_payment_plans
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT public.is_demo_user(auth.uid()))
  WITH CHECK (NOT public.is_demo_user(auth.uid()));
CREATE POLICY "dpp_demo_no_write_del" ON public.deal_payment_plans
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT public.is_demo_user(auth.uid()));

CREATE TRIGGER trg_dpp_updated
  BEFORE UPDATE ON public.deal_payment_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------
-- deal_payment_installments
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deal_payment_installments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_plan_id   uuid NOT NULL REFERENCES public.deal_payment_plans(id) ON DELETE CASCADE,
  deal_id           uuid NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  organization_id   uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  position          integer NOT NULL DEFAULT 1,
  label             text NOT NULL DEFAULT 'Rate',
  amount            numeric(12,2) NOT NULL DEFAULT 0,
  currency          text NOT NULL DEFAULT 'EUR',
  due_date          date,
  status            public.payment_installment_status NOT NULL DEFAULT 'scheduled',
  invoiced_at       timestamptz,
  paid_at           timestamptz,
  paid_amount       numeric(12,2),
  payment_reference text,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dpi_plan_idx     ON public.deal_payment_installments (payment_plan_id);
CREATE INDEX IF NOT EXISTS dpi_deal_idx     ON public.deal_payment_installments (deal_id);
CREATE INDEX IF NOT EXISTS dpi_org_due_idx  ON public.deal_payment_installments (organization_id, due_date);
CREATE INDEX IF NOT EXISTS dpi_org_status_idx ON public.deal_payment_installments (organization_id, status);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_payment_installments TO authenticated;
GRANT ALL ON public.deal_payment_installments TO service_role;

ALTER TABLE public.deal_payment_installments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "dpi_select" ON public.deal_payment_installments
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

CREATE POLICY "dpi_insert" ON public.deal_payment_installments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  );

CREATE POLICY "dpi_update" ON public.deal_payment_installments
  FOR UPDATE TO authenticated
  USING (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  )
  WITH CHECK (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  );

CREATE POLICY "dpi_delete" ON public.deal_payment_installments
  FOR DELETE TO authenticated
  USING (
    public.is_org_member(organization_id)
    AND public.has_permission('edit_leads', organization_id)
  );

CREATE POLICY "dpi_demo_no_write_ins" ON public.deal_payment_installments
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_demo_user(auth.uid()));
CREATE POLICY "dpi_demo_no_write_upd" ON public.deal_payment_installments
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT public.is_demo_user(auth.uid()))
  WITH CHECK (NOT public.is_demo_user(auth.uid()));
CREATE POLICY "dpi_demo_no_write_del" ON public.deal_payment_installments
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT public.is_demo_user(auth.uid()));

CREATE TRIGGER trg_dpi_updated
  BEFORE UPDATE ON public.deal_payment_installments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------
-- Helper: markiert offene, fällige Raten als überfällig.
-- Manuell aufrufbar; optional via pg_cron einplanen.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.payment_installments_mark_overdue()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  UPDATE public.deal_payment_installments
     SET status = 'overdue'
   WHERE status IN ('scheduled','invoiced')
     AND due_date IS NOT NULL
     AND due_date < current_date;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.payment_installments_mark_overdue() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.payment_installments_mark_overdue() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_installments_mark_overdue() TO service_role;
