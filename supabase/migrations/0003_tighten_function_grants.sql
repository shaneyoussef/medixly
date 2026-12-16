-- Medixly — close two gaps Supabase's own database linter found after the
-- first two migrations were applied.
--
-- 1. Supabase grants EXECUTE on every new function to anon and authenticated
--    by default. `revoke ... from public` does not remove those role-specific
--    grants, so a visitor with no session could still reach the request
--    functions over the REST API. They would fail — the functions check
--    auth.uid() — but a signed-out caller should not reach them at all.
--
-- 2. reject_history_rewrite had no pinned search_path, unlike every other
--    function here.

-- Trigger functions are called by the database, never by a client.
revoke all on function public.handle_new_auth_user() from anon, authenticated;
revoke all on function public.touch_updated_at() from anon, authenticated;
revoke all on function public.reject_history_rewrite() from anon, authenticated;

-- These three are the real API, but only for someone who is signed in.
revoke all on function public.is_clinical_staff(uuid) from anon;
revoke all on function public.transition_service_request(uuid, text, text) from anon;
revoke all on function public.assign_service_request(uuid, uuid) from anon;

grant execute on function public.is_clinical_staff(uuid) to authenticated;
grant execute on function public.transition_service_request(uuid, text, text) to authenticated;
grant execute on function public.assign_service_request(uuid, uuid) to authenticated;

-- Pin the search_path so this trigger cannot be redirected to another schema.
create or replace function public.reject_history_rewrite()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  raise exception 'request_event is append-only';
end;
$$;

revoke all on function public.reject_history_rewrite() from anon, authenticated;
