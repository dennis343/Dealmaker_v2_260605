-- 1) Multi-tenant safety: personal API keys must be unique per (user, org, provider),
--    not per (user, provider). Otherwise upsert in org B overwrites the row from org A
--    and silently re-tags it to org B.
ALTER TABLE public.user_api_keys
  DROP CONSTRAINT IF EXISTS user_api_keys_user_id_provider_key;

-- Deduplicate any pre-existing collisions before adding the new unique constraint.
-- Keep the most recently set row per (user_id, organization_id, provider).
DELETE FROM public.user_api_keys a
USING public.user_api_keys b
WHERE a.user_id = b.user_id
  AND a.organization_id = b.organization_id
  AND a.provider = b.provider
  AND a.ctid < b.ctid;

ALTER TABLE public.user_api_keys
  ADD CONSTRAINT user_api_keys_user_org_provider_key
  UNIQUE (user_id, organization_id, provider);

-- 2) Lock down SECURITY DEFINER crypto helpers — they must NEVER be callable
--    via PostgREST by anon/authenticated. Only service_role (server) needs them.
REVOKE EXECUTE ON FUNCTION public.encrypt_api_key(text, text) FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.decrypt_api_key(text, text) FROM anon, authenticated, PUBLIC;