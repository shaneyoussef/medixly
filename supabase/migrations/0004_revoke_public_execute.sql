-- Medixly — finish what 0003 started.
--
-- Revoking EXECUTE from anon and authenticated is not enough on its own:
-- those roles also inherit the grant Postgres gives to PUBLIC when a function
-- is created. The trigger functions kept theirs, so a signed-out caller could
-- still reach handle_new_auth_user over the REST API. Revoke PUBLIC too.

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.reject_history_rewrite() from public, anon, authenticated;
