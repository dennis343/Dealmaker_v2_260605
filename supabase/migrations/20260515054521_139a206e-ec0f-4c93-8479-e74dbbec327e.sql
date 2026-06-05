-- ─── Organisations-API-Keys ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.org_api_keys (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider        text NOT NULL CHECK (provider IN ('openai','anthropic','mistral')),
  key_masked      text NOT NULL,
  key_enc         text NOT NULL,
  is_valid        boolean,
  last_checked    timestamptz,
  last_used_at    timestamptz,
  set_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  set_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, provider)
);

ALTER TABLE public.org_api_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "org_api_keys_super_admin_select" ON public.org_api_keys FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
CREATE POLICY "org_api_keys_super_admin_insert" ON public.org_api_keys FOR INSERT
  WITH CHECK (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
CREATE POLICY "org_api_keys_super_admin_update" ON public.org_api_keys FOR UPDATE
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));
CREATE POLICY "org_api_keys_super_admin_delete" ON public.org_api_keys FOR DELETE
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));

-- ─── Persönliche API-Keys ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_api_keys (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider        text NOT NULL CHECK (provider IN ('openai','anthropic','mistral')),
  key_masked      text NOT NULL,
  key_enc         text NOT NULL,
  is_valid        boolean,
  last_checked    timestamptz,
  set_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

ALTER TABLE public.user_api_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_api_keys_self_select" ON public.user_api_keys FOR SELECT
  USING (user_id = auth.uid());
CREATE POLICY "user_api_keys_self_insert" ON public.user_api_keys FOR INSERT
  WITH CHECK (user_id = auth.uid() AND public.is_org_member(organization_id));
CREATE POLICY "user_api_keys_self_update" ON public.user_api_keys FOR UPDATE
  USING (user_id = auth.uid());
CREATE POLICY "user_api_keys_self_delete" ON public.user_api_keys FOR DELETE
  USING (user_id = auth.uid());
CREATE POLICY "user_api_keys_admin_overview" ON public.user_api_keys FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));

-- ─── KI-Nutzungsprotokoll ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_usage_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  module_key      text NOT NULL,
  provider        text NOT NULL,
  model           text NOT NULL,
  ai_mode         text NOT NULL CHECK (ai_mode IN ('dsgvo','balanced','performance')),
  input_tokens    int  NOT NULL DEFAULT 0,
  output_tokens   int  NOT NULL DEFAULT 0,
  cost_usd        numeric(12,6) NOT NULL DEFAULT 0,
  key_source      text NOT NULL CHECK (key_source IN ('system','org','personal')),
  user_id         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  session_id      uuid,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_org_created ON public.ai_usage_log(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_module ON public.ai_usage_log(organization_id, module_key, created_at DESC);

ALTER TABLE public.ai_usage_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_usage_log_org_select" ON public.ai_usage_log FOR SELECT
  USING (public.is_org_member(organization_id) AND public.has_permission('manage_system_settings', organization_id));

-- ─── Modell-Preise ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_model_pricing (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider        text NOT NULL,
  model           text NOT NULL,
  input_per_1m    numeric(10,4) NOT NULL,
  output_per_1m   numeric(10,4) NOT NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, model)
);

ALTER TABLE public.ai_model_pricing ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_model_pricing_authenticated_select" ON public.ai_model_pricing FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "ai_model_pricing_super_admin_write" ON public.ai_model_pricing FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = auth.uid() AND m.status = 'active' AND r.name = 'Super Admin'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.organization_members m
    JOIN public.roles r ON r.id = m.role_id
    WHERE m.user_id = auth.uid() AND m.status = 'active' AND r.name = 'Super Admin'
  ));

INSERT INTO public.ai_model_pricing (provider, model, input_per_1m, output_per_1m) VALUES
  ('openai',    'gpt-4o',                 5.00,  15.00),
  ('openai',    'gpt-4o-mini',            0.15,   0.60),
  ('anthropic', 'claude-sonnet-4-5',      3.00,  15.00),
  ('anthropic', 'claude-haiku-20240307',  0.25,   1.25),
  ('mistral',   'mistral-large-latest',   3.00,   9.00),
  ('mistral',   'mistral-small-latest',   0.20,   0.60)
ON CONFLICT (provider, model) DO NOTHING;

CREATE TRIGGER set_ai_model_pricing_updated_at
  BEFORE UPDATE ON public.ai_model_pricing
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── Crypto-Funktionen (nur Service-Role) ────────────────────
CREATE OR REPLACE FUNCTION public.encrypt_api_key(plain_key text, encryption_key text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions
AS $$ SELECT encode(extensions.pgp_sym_encrypt(plain_key, encryption_key), 'base64'); $$;

CREATE OR REPLACE FUNCTION public.decrypt_api_key(enc_key text, encryption_key text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions
AS $$ SELECT extensions.pgp_sym_decrypt(decode(enc_key, 'base64')::bytea, encryption_key); $$;

REVOKE ALL ON FUNCTION public.encrypt_api_key(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.decrypt_api_key(text, text) FROM PUBLIC;