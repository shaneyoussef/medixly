-- Medixly — keep the profile in step with the auth record, have the database
-- itself record identity changes, and close the silent phone-takeover path.
--
-- Three gaps this closes:
--
-- 1. The profile was only ever written at user creation. A guest who proves
--    their number later (the upgrade flow) kept is_guest = true forever, and
--    phone_e164 / phone_verified_at stayed empty — the account worked, but
--    the record of *who proved what, when* did not exist.
--
-- 2. Nothing recorded an identity change. A phone or email change is the
--    moment account takeover looks exactly like normal use, so the database
--    writes those events itself — an application bug cannot skip them.
--
-- 3. With no passwords, the number IS the account. Supabase lets any active
--    session start a phone change, so a stolen session was a permanent
--    takeover. A permanent account can no longer change its own sign-in
--    number through the bare auth API; the pharmacy acting through the
--    Supabase dashboard still can (that is the documented recovery path),
--    and guests proving their first number are untouched.

-- ---------------------------------------------------------------------------
-- 1. Profile creation: stamp verified channels at birth, not just the values.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  default_org uuid;
begin
  select id into default_org from public.organization order by created_at limit 1;

  insert into public.patient_profile (
    id, organization_id, is_guest, phone_e164, email, phone_verified_at, email_verified_at
  )
  values (
    new.id,
    default_org,
    coalesce(new.is_anonymous, false),
    new.phone,
    new.email,
    case when new.phone is not null then new.phone_confirmed_at end,
    case when new.email is not null then new.email_confirmed_at end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Profile sync + identity-change audit, fired after any auth.users update.
--
-- The upsert only runs when an identity column actually changed: Supabase
-- touches auth.users on every sign-in (last_sign_in_at), and a sign-in must
-- not rewrite the profile or bump its updated_at.
-- ---------------------------------------------------------------------------
create or replace function public.sync_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org uuid;
  v_actor_role text;
begin
  if new.phone is not distinct from old.phone
     and new.email is not distinct from old.email
     and new.is_anonymous is not distinct from old.is_anonymous
     and new.phone_confirmed_at is not distinct from old.phone_confirmed_at
     and new.email_confirmed_at is not distinct from old.email_confirmed_at then
    return new;
  end if;

  insert into public.patient_profile (
    id, organization_id, is_guest, phone_e164, email, phone_verified_at, email_verified_at
  )
  select
    new.id,
    (select id from public.organization order by created_at limit 1),
    coalesce(new.is_anonymous, false),
    new.phone,
    new.email,
    case when new.phone is not null then new.phone_confirmed_at end,
    case when new.email is not null then new.email_confirmed_at end
  on conflict (id) do update set
    is_guest          = excluded.is_guest,
    phone_e164        = excluded.phone_e164,
    email             = excluded.email,
    phone_verified_at = excluded.phone_verified_at,
    email_verified_at = excluded.email_verified_at;

  -- Who did this: the account holder through the API, or the pharmacy through
  -- the dashboard (no user JWT present).
  v_actor_role := case when auth.uid() = new.id then 'patient' else 'system' end;
  select organization_id into v_org from public.patient_profile where id = new.id;

  if coalesce(old.is_anonymous, false) and not coalesce(new.is_anonymous, false) then
    insert into public.audit_event
      (organization_id, actor_user_id, actor_role, action, subject_table, subject_id)
    values
      (v_org, new.id, v_actor_role, 'auth.guest_upgraded', 'patient_profile', new.id::text);
  end if;

  if new.phone is distinct from old.phone then
    insert into public.audit_event
      (organization_id, actor_user_id, actor_role, action, subject_table, subject_id, detail)
    values
      (v_org, new.id, v_actor_role, 'auth.phone_changed', 'patient_profile', new.id::text,
       jsonb_build_object(
         'from', case when old.phone is null then null else '***' || right(old.phone, 4) end,
         'to',   case when new.phone is null then null else '***' || right(new.phone, 4) end
       ));
  end if;

  if new.email is distinct from old.email then
    insert into public.audit_event
      (organization_id, actor_user_id, actor_role, action, subject_table, subject_id, detail)
    values
      (v_org, new.id, v_actor_role, 'auth.email_changed', 'patient_profile', new.id::text,
       jsonb_build_object(
         'from', case when old.email is null then null else '***@' || split_part(old.email, '@', 2) end,
         'to',   case when new.email is null then null else '***@' || split_part(new.email, '@', 2) end
       ));
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update on auth.users
  for each row execute function public.sync_auth_user_profile();

-- ---------------------------------------------------------------------------
-- 3. The phone-takeover guard.
--
-- Guests proving their first number pass (old.is_anonymous). The pharmacy
-- acting through the Supabase dashboard passes (no user JWT, so auth.uid()
-- is null) — that is the recovery path if the pharmacist loses a phone.
-- Everyone else — a permanent account changing its own number through the
-- bare API — is refused until a dedicated re-verification flow exists.
-- ---------------------------------------------------------------------------
create or replace function public.guard_phone_change()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if new.phone is distinct from old.phone
     and not coalesce(old.is_anonymous, false)
     and auth.uid() = old.id then
    raise exception 'changing the sign-in number needs the verified change flow'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_guard_phone on auth.users;
create trigger on_auth_user_guard_phone
  before update on auth.users
  for each row execute function public.guard_phone_change();

-- ---------------------------------------------------------------------------
-- Grants. Trigger functions are called by the database, never by a client;
-- revoke the lot, including the PUBLIC grant Postgres adds on creation.
-- ---------------------------------------------------------------------------
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.sync_auth_user_profile() from public, anon, authenticated;
revoke all on function public.guard_phone_change() from public, anon, authenticated;
