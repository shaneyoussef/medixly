-- Medixly — let an account attach its FIRST phone number, while still
-- blocking changes to an existing one.
--
-- 0005 blocked every self-service phone change, which also stopped a Google
-- sign-in (email-only account) from adding its first number — the profile
-- completion step needs exactly that. The takeover the guard exists to stop
-- is changing the number on a phone-anchored account, where the number IS
-- the only way in. Attaching a first number to an email-anchored account is
-- a different risk: the account stays reachable by email, the phone-changed
-- notification email fires, and the change is audited.

create or replace function public.guard_phone_change()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  -- Blocked: a permanent account changing an EXISTING number through the bare
  -- API. Allowed: guests proving their first number (old.is_anonymous), the
  -- pharmacy acting through the dashboard (auth.uid() is null), and — new
  -- here — an account with no number yet attaching its first one.
  if new.phone is distinct from old.phone
     and old.phone is not null
     and not coalesce(old.is_anonymous, false)
     and auth.uid() = old.id then
    raise exception 'changing the sign-in number needs the verified change flow'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- create or replace preserves the revokes from 0005; restated so the file
-- stands on its own.
revoke all on function public.guard_phone_change() from public, anon, authenticated;
