-- Medixly — recovery code backup of a device key (DECISIONS C-46).
--
-- The private key is encrypted on the device with a key derived from a
-- recovery code the pharmacist keeps offline. Only that ciphertext is stored
-- here: the database never holds the private key or the code. Typing the code
-- on a new device restores the same key pair, so sealed history stays
-- readable after a lost or reset phone.

create table if not exists public.key_backup (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  public_key  text        not null check (public_key ~ '^[A-Za-z0-9_-]{40,200}$'),
  salt        text        not null check (salt ~ '^[A-Za-z0-9_-]{16,64}$'),
  iterations  int         not null check (iterations between 600000 and 10000000),
  nonce       text        not null check (nonce ~ '^[A-Za-z0-9_-]{12,32}$'),
  -- Postgres caps a regex repeat count at 255, so length is checked apart.
  ciphertext  text        not null check (length(ciphertext) between 40 and 400 and ciphertext ~ '^[A-Za-z0-9_-]+$'),
  created_at  timestamptz not null default now()
);

alter table public.key_backup enable row level security;
alter table public.key_backup force row level security;

-- Each person reads only their own backup. Nobody writes it directly.
create policy key_backup_select_own
  on public.key_backup for select
  using (user_id = (select auth.uid()));

grant select on public.key_backup to authenticated;

-- ---------------------------------------------------------------------------
-- Save (or replace) the caller's backup. The key being backed up must be the
-- one the caller has published, so a backup can never point at someone
-- else's key. A new code replaces the old one, which then stops working.
-- ---------------------------------------------------------------------------
create or replace function public.save_key_backup(
  p_public_key text,
  p_salt       text,
  p_iterations int,
  p_nonce      text,
  p_ciphertext text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_org   uuid;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.device_public_key k where k.user_id = v_actor and k.public_key = p_public_key
  ) then
    raise exception 'that is not your published key' using errcode = '22023';
  end if;

  insert into public.key_backup (user_id, public_key, salt, iterations, nonce, ciphertext, created_at)
  values (v_actor, p_public_key, p_salt, p_iterations, p_nonce, p_ciphertext, now())
  on conflict (user_id) do update
     set public_key = excluded.public_key,
         salt = excluded.salt,
         iterations = excluded.iterations,
         nonce = excluded.nonce,
         ciphertext = excluded.ciphertext,
         created_at = now();

  select organization_id into v_org from public.staff_membership where user_id = v_actor and is_active limit 1;
  insert into public.audit_event (organization_id, actor_user_id, actor_role, action, subject_table, subject_id)
  values (v_org, v_actor, coalesce((select role from public.staff_membership where user_id = v_actor and is_active limit 1), 'patient'),
          'e2e.key_backup_saved', 'key_backup', v_actor::text);
end;
$$;

-- A restore happens on the device, where the server cannot see it. This
-- leaves a trace in the audit trail when a key is brought to a new device.
create or replace function public.record_key_restore()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (select 1 from public.key_backup b where b.user_id = v_actor) then
    raise exception 'no backup to restore' using errcode = 'P0002';
  end if;
  insert into public.audit_event (organization_id, actor_user_id, actor_role, action, subject_table, subject_id)
  values ((select organization_id from public.staff_membership where user_id = v_actor and is_active limit 1),
          v_actor,
          coalesce((select role from public.staff_membership where user_id = v_actor and is_active limit 1), 'patient'),
          'e2e.key_restored', 'key_backup', v_actor::text);
end;
$$;

revoke all on function public.save_key_backup(text, text, int, text, text) from public, anon;
revoke all on function public.record_key_restore() from public, anon;
grant execute on function public.save_key_backup(text, text, int, text, text) to authenticated;
grant execute on function public.record_key_restore() to authenticated;
