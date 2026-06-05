
REVOKE EXECUTE ON FUNCTION public.grant_eskalator_full_access(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_eskalator_member_grant() FROM PUBLIC, anon, authenticated;
