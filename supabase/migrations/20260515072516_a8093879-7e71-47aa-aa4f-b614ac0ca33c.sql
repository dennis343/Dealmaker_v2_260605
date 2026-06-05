-- Lock down sensitive columns on organizations
REVOKE SELECT (
  smtp_host, smtp_port, smtp_username, smtp_password_encrypted,
  smtp_from_email, smtp_use_tls,
  trial_card_holder, trial_card_brand, trial_card_last4, trial_card_exp
) ON public.organizations FROM authenticated, anon;

-- Revoke anon EXECUTE on internal helpers
REVOKE EXECUTE ON FUNCTION public.is_demo_user(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.reset_demo_environment(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.user_can_use_script(uuid) FROM anon;