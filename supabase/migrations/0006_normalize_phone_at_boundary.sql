-- Medixly — normalize the phone number at the database boundary.
--
-- Found by the first live sign-up attempt (2026-09-13): the auth service can
-- store a number WITHOUT the leading '+' (observed with a configured test
-- OTP number). The E.164 check constraint on patient_profile.phone_e164 then
-- rejected the profile insert and the entire sign-up failed with a 500.
--
-- The app always sends canonical E.164, but the database is the last line of
-- defence: prefix the '+' when it is missing, in both the insert trigger and
-- the update sync. Values that are already correct pass through unchanged.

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
    case
      when new.phone is not null and new.phone not like '+%' then '+' || new.phone
      else new.phone
    end,
    new.email,
    case when new.phone is not null then new.phone_confirmed_at end,
    case when new.email is not null then new.email_confirmed_at end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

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
    case
      when new.phone is not null and new.phone not like '+%' then '+' || new.phone
      else new.phone
    end,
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

-- create or replace preserves the revokes from 0005; restated so the file
-- stands on its own.
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.sync_auth_user_profile() from public, anon, authenticated;
