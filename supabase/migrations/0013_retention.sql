-- Medixly — retention of chat and requests (owner decision D-30, option B).
--
-- The pharmacy is the custodian under PHIPA and decides retention through a
-- written policy; clinically relevant content is documented in the pharmacy's
-- own system, so Medixly keeps chat and request details only as long as that
-- purpose needs:
--
--   * chat messages          — deleted N days after they were sent (default 365)
--   * closed requests        — deleted N days after they closed    (default 365)
--   * guest accounts that never sent anything — deleted after N days (default 30)
--
-- A records hold (an access request, a complaint, a College or IPC review)
-- stops all deletion for that patient until it is released (PHIPA s. 13(2)).
-- Patients cannot delete the pharmacy's copy; they can clear the chat from
-- their own view. Individual staff cannot delete anything: the scheduled purge
-- is the only path, and every run is written to the audit trail as counts.

-- ---------------------------------------------------------------------------
-- The pharmacy's policy. One row per pharmacy; defaults apply without one.
-- ---------------------------------------------------------------------------
create table if not exists public.retention_policy (
  organization_id     uuid primary key references public.organization (id) on delete cascade,
  chat_days           int  not null default 365 check (chat_days between 30 and 3650),
  closed_request_days int  not null default 365 check (closed_request_days between 30 and 3650),
  empty_guest_days    int  not null default 30  check (empty_guest_days between 7 and 365),
  updated_at          timestamptz not null default now(),
  updated_by          uuid references auth.users (id)
);

alter table public.retention_policy enable row level security;
alter table public.retention_policy force row level security;

create policy retention_policy_select_staff
  on public.retention_policy for select
  using (public.is_clinical_staff(organization_id));

-- ---------------------------------------------------------------------------
-- Records holds. While one is active for a patient, nothing of theirs is
-- deleted. A hold is released, never erased.
-- ---------------------------------------------------------------------------
create table if not exists public.records_hold (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid        not null references public.organization (id),
  patient_id       uuid        not null references public.patient_profile (id),
  reason           text        not null check (length(btrim(reason)) between 3 and 500),
  placed_by        uuid        not null references auth.users (id),
  placed_at        timestamptz not null default now(),
  released_by      uuid        references auth.users (id),
  released_at      timestamptz
);

create index if not exists records_hold_active_idx
  on public.records_hold (patient_id) where released_at is null;

alter table public.records_hold enable row level security;
alter table public.records_hold force row level security;

create policy records_hold_select_staff
  on public.records_hold for select
  using (public.is_clinical_staff(organization_id));

-- ---------------------------------------------------------------------------
-- "Clear chat" for the patient: hides earlier messages from their own view.
-- The pharmacy's copy is untouched.
-- ---------------------------------------------------------------------------
alter table public.chat_conversation
  add column if not exists patient_cleared_before timestamptz;

drop policy if exists chat_message_select on public.chat_message;
create policy chat_message_select
  on public.chat_message for select
  using (exists (
    select 1 from public.chat_conversation c
     where c.id = chat_message.conversation_id
       and (
         c.patient_id is distinct from (select auth.uid())
         or c.patient_cleared_before is null
         or chat_message.created_at > c.patient_cleared_before
       )
  ));

create or replace function public.clear_my_chat()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.chat_conversation
     set patient_cleared_before = now()
   where patient_id = v_actor;
end;
$$;

-- The periods a patient's own pharmacy applies, for the privacy notice.
create or replace function public.patient_retention_policy()
returns table (chat_days int, closed_request_days int)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.patient_profile where id = auth.uid();
  if v_org is null then
    raise exception 'no patient profile' using errcode = 'P0002';
  end if;
  return query
    select coalesce(p.chat_days, 365), coalesce(p.closed_request_days, 365)
      from (select v_org as organization_id) o
      left join public.retention_policy p on p.organization_id = o.organization_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- History stays append-only for everyone. The one exception is a delete made
-- by the retention purge below, which sets a transaction-local flag. API
-- roles have no delete rights on these tables at all, so they cannot reach
-- this path.
-- ---------------------------------------------------------------------------
create or replace function public.reject_history_rewrite()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if tg_op = 'DELETE' and current_setting('medixly.retention_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'request_event is append-only';
end;
$$;

create or replace function public.reject_chat_message_rewrite()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if tg_op = 'DELETE' and current_setting('medixly.retention_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'chat_message is append-only';
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff commands. Clinical staff of the patient's own pharmacy only.
-- ---------------------------------------------------------------------------
create or replace function public.place_records_hold(p_patient_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_org   uuid;
  v_id    uuid;
begin
  select organization_id into v_org from public.patient_profile where id = p_patient_id;
  if v_actor is null or v_org is null or not public.is_clinical_staff(v_org) then
    raise exception 'patient not found' using errcode = 'P0002';
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 3 and 500 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;

  insert into public.records_hold (organization_id, patient_id, reason, placed_by)
  values (v_org, p_patient_id, btrim(p_reason), v_actor)
  returning id into v_id;

  insert into public.audit_event (organization_id, actor_user_id, actor_role, action, subject_table, subject_id)
  values (v_org, v_actor, 'staff', 'retention.hold_placed', 'records_hold', v_id::text);
  return v_id;
end;
$$;

create or replace function public.release_records_hold(p_hold_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_hold  public.records_hold;
begin
  select * into v_hold from public.records_hold where id = p_hold_id and released_at is null;
  if v_actor is null or not found or not public.is_clinical_staff(v_hold.organization_id) then
    raise exception 'hold not found' using errcode = 'P0002';
  end if;

  update public.records_hold set released_by = v_actor, released_at = now() where id = p_hold_id;

  insert into public.audit_event (organization_id, actor_user_id, actor_role, action, subject_table, subject_id)
  values (v_hold.organization_id, v_actor, 'staff', 'retention.hold_released', 'records_hold', p_hold_id::text);
end;
$$;

create or replace function public.set_retention_policy(
  p_chat_days int,
  p_closed_request_days int,
  p_empty_guest_days int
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
  -- Only a pharmacist sets the pharmacy's policy.
  select sm.organization_id into v_org
    from public.staff_membership sm
   where sm.user_id = v_actor and sm.is_active and sm.role = 'pharmacist'
   limit 1;
  if v_actor is null or v_org is null then
    raise exception 'only a pharmacist can change the retention policy' using errcode = '42501';
  end if;

  insert into public.retention_policy (organization_id, chat_days, closed_request_days, empty_guest_days, updated_at, updated_by)
  values (v_org, p_chat_days, p_closed_request_days, p_empty_guest_days, now(), v_actor)
  on conflict (organization_id) do update
     set chat_days = excluded.chat_days,
         closed_request_days = excluded.closed_request_days,
         empty_guest_days = excluded.empty_guest_days,
         updated_at = now(),
         updated_by = v_actor;

  insert into public.audit_event (organization_id, actor_user_id, actor_role, action, subject_table, subject_id, detail)
  values (v_org, v_actor, 'staff', 'retention.policy_changed', 'retention_policy', v_org::text,
          jsonb_build_object('chat_days', p_chat_days, 'closed_request_days', p_closed_request_days,
                             'empty_guest_days', p_empty_guest_days));
end;
$$;

-- ---------------------------------------------------------------------------
-- The purge. Runs on a schedule as the database owner; no API role may call
-- it. Deletes only what the policy says has expired, never anything under an
-- active hold, and records what it did as counts — never content.
-- ---------------------------------------------------------------------------
create or replace function public.purge_expired_records()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org      record;
  v_messages int;
  v_requests int;
  v_guests   int;
  v_total    jsonb := '[]'::jsonb;
begin
  perform set_config('medixly.retention_purge', 'on', true);

  for v_org in
    select o.id,
           coalesce(p.chat_days, 365) as chat_days,
           coalesce(p.closed_request_days, 365) as closed_request_days,
           coalesce(p.empty_guest_days, 30) as empty_guest_days
      from public.organization o
      left join public.retention_policy p on p.organization_id = o.id
  loop
    delete from public.chat_message m
     using public.chat_conversation c
     where m.conversation_id = c.id
       and c.organization_id = v_org.id
       and m.created_at < now() - make_interval(days => v_org.chat_days)
       and not exists (
         select 1 from public.records_hold h
          where h.patient_id = c.patient_id and h.released_at is null
       );
    get diagnostics v_messages = row_count;

    delete from public.service_request r
     where r.organization_id = v_org.id
       and r.status in ('COMPLETED', 'REJECTED', 'CANCELLED')
       and r.updated_at < now() - make_interval(days => v_org.closed_request_days)
       and not exists (
         select 1 from public.records_hold h
          where h.patient_id = r.patient_id and h.released_at is null
       );
    get diagnostics v_requests = row_count;

    -- A guest who never sent anything leaves no record behind.
    delete from auth.users u
     using public.patient_profile p
     where p.id = u.id
       and p.organization_id = v_org.id
       and p.is_guest
       and u.created_at < now() - make_interval(days => v_org.empty_guest_days)
       and not exists (select 1 from public.service_request r where r.patient_id = p.id)
       and not exists (
         select 1 from public.chat_message m
           join public.chat_conversation c on c.id = m.conversation_id
          where c.patient_id = p.id
       )
       and not exists (select 1 from public.records_hold h where h.patient_id = p.id)
       and not exists (select 1 from public.staff_membership sm where sm.user_id = p.id);
    get diagnostics v_guests = row_count;

    insert into public.audit_event (organization_id, actor_role, action, subject_table, detail)
    values (v_org.id, 'system', 'retention.purged', 'organization',
            jsonb_build_object('chat_messages', v_messages, 'closed_requests', v_requests,
                               'empty_guests', v_guests));

    v_total := v_total || jsonb_build_object(
      'organization_id', v_org.id, 'chat_messages', v_messages,
      'closed_requests', v_requests, 'empty_guests', v_guests);
  end loop;

  perform set_config('medixly.retention_purge', 'off', true);
  return v_total;
end;
$$;

revoke all on function public.clear_my_chat() from public, anon;
revoke all on function public.patient_retention_policy() from public, anon;
revoke all on function public.place_records_hold(uuid, text) from public, anon;
revoke all on function public.release_records_hold(uuid) from public, anon;
revoke all on function public.set_retention_policy(int, int, int) from public, anon;
revoke all on function public.purge_expired_records() from public, anon, authenticated;
revoke all on function public.reject_history_rewrite() from public, anon, authenticated;
revoke all on function public.reject_chat_message_rewrite() from public, anon, authenticated;

grant execute on function public.clear_my_chat() to authenticated;
grant execute on function public.patient_retention_policy() to authenticated;
grant execute on function public.place_records_hold(uuid, text) to authenticated;
grant execute on function public.release_records_hold(uuid) to authenticated;
grant execute on function public.set_retention_policy(int, int, int) to authenticated;
grant select on public.retention_policy, public.records_hold to authenticated;

-- Nightly at 03:17 UTC, where the scheduler exists (Supabase). Local test
-- databases have no pg_cron and skip this.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('medixly-retention-purge', '17 3 * * *', 'select public.purge_expired_records()');
  end if;
end;
$$;
