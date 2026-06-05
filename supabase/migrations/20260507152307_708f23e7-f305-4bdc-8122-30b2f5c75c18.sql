-- Devices table
CREATE TABLE public.user_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  device_name text NOT NULL,
  platform text,
  user_agent text,
  phone_number text,
  last_seen_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  paired_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_user_devices_user ON public.user_devices(user_id) WHERE is_active;
CREATE INDEX idx_user_devices_org ON public.user_devices(organization_id);

ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;

-- Self management
CREATE POLICY ud_self_select ON public.user_devices FOR SELECT
  USING (user_id = auth.uid());
CREATE POLICY ud_self_insert ON public.user_devices FOR INSERT
  WITH CHECK (user_id = auth.uid() AND is_org_member(organization_id));
CREATE POLICY ud_self_update ON public.user_devices FOR UPDATE
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY ud_self_delete ON public.user_devices FOR DELETE
  USING (user_id = auth.uid());

-- Admin management (manage_users permission)
CREATE POLICY ud_admin_all ON public.user_devices FOR ALL
  USING (is_org_member(organization_id) AND has_permission('manage_users', organization_id))
  WITH CHECK (is_org_member(organization_id) AND has_permission('manage_users', organization_id));

-- Enforce max 3 active devices per user
CREATE OR REPLACE FUNCTION public.enforce_device_limit()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _cnt int;
BEGIN
  IF NEW.is_active THEN
    SELECT count(*) INTO _cnt FROM public.user_devices
      WHERE user_id = NEW.user_id AND is_active
        AND (TG_OP = 'INSERT' OR id <> NEW.id);
    IF _cnt >= 3 THEN
      RAISE EXCEPTION 'device_limit_reached: max 3 active devices per user';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_user_devices_limit
  BEFORE INSERT OR UPDATE ON public.user_devices
  FOR EACH ROW EXECUTE FUNCTION public.enforce_device_limit();

CREATE TRIGGER trg_user_devices_updated_at
  BEFORE UPDATE ON public.user_devices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Pairing tokens (hashed, short-lived)
CREATE TABLE public.device_pairing_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  device_name_hint text,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  consumed_device_id uuid REFERENCES public.user_devices(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_dpt_user ON public.device_pairing_tokens(user_id);
CREATE INDEX idx_dpt_expires ON public.device_pairing_tokens(expires_at);

ALTER TABLE public.device_pairing_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY dpt_self_select ON public.device_pairing_tokens FOR SELECT
  USING (user_id = auth.uid());
-- Inserts/updates/deletes only via server functions (service role)
