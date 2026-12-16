-- Medixly — service requests, their history, and staff assignment.
--
-- Every patient service writes into these tables. The lifecycle mirrors
-- src/lib/requests/status.ts, and the database enforces the parts a server
-- bug could otherwise get wrong: who owns a request, who may change it, and
-- that history is append-only.
--
-- Status: NOT YET APPLIED to any Supabase project.

create table if not exists public.service_request (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid        not null references public.organization (id),
  patient_id       uuid        not null references public.patient_profile (id) on delete cascade,

  -- Matches SERVICE_IDS in src/lib/services/registry.ts.
  service_id       text        not null check (service_id in (
                     'REFILL','ASK_PHARMACIST','NEW_PRESCRIPTION','TRANSFER','NEW_MEDICATION',
                     'SHOP','VACCINE','MINOR_AILMENT','VIDEO_CALL','COPAY','MEDICATION_PICKUP')),

  status           text        not null default 'SUBMITTED' check (status in (
                     'SUBMITTED','NEEDS_INFO','IN_PROGRESS','READY','COMPLETED','REJECTED','CANCELLED')),

  -- Short human reference staff can read out on the phone.
  reference        text        not null,

  assignee_id      uuid        references auth.users (id),

  submitted_at     timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  -- A retried submission carries the same key and must not create a second
  -- request. The unique index below is what actually guarantees that.
  idempotency_key  text        not null,

  unique (organization_id, reference)
);

create unique index if not exists service_request_idempotency_idx
  on public.service_request (patient_id, idempotency_key);

create index if not exists service_request_queue_idx
  on public.service_request (organization_id, status, submitted_at);

create index if not exists service_request_patient_idx
  on public.service_request (patient_id, submitted_at desc);

alter table public.service_request enable row level security;
alter table public.service_request force row level security;

-- A patient sees their own requests. Nothing else.
create policy service_request_select_own
  on public.service_request for select
  using (patient_id = (select auth.uid()));

-- Clinical staff see their own pharmacy's requests.
create policy service_request_select_staff
  on public.service_request for select
  using (public.is_clinical_staff(organization_id));

-- No insert, update or delete policy at all. Every change goes through a
-- server command that checks the actor and that the transition is legal;
-- clients cannot write status, assignee or ownership directly.

-- ---------------------------------------------------------------------------
-- History. Append-only: the record of what happened is never rewritten.
-- ---------------------------------------------------------------------------
create table if not exists public.request_event (
  id               bigint generated always as identity primary key,
  request_id       uuid        not null references public.service_request (id) on delete cascade,
  from_status      text,
  to_status        text        not null,
  actor_kind       text        not null check (actor_kind in ('patient', 'staff', 'system')),
  actor_user_id    uuid,
  -- Shown to the patient, so it is written for them, not for a log.
  note             text        check (note is null or length(note) <= 2000),
  occurred_at      timestamptz not null default now()
);

create index if not exists request_event_request_idx
  on public.request_event (request_id, occurred_at);

alter table public.request_event enable row level security;
alter table public.request_event force row level security;

create policy request_event_select_own
  on public.request_event for select
  using (exists (
    select 1 from public.service_request r
     where r.id = request_event.request_id
       and r.patient_id = (select auth.uid())
  ));

create policy request_event_select_staff
  on public.request_event for select
  using (exists (
    select 1 from public.service_request r
     where r.id = request_event.request_id
       and public.is_clinical_staff(r.organization_id)
  ));

-- History cannot be edited or deleted by anyone through the API, including
-- the pharmacy: a correction is a new event, never an altered one.
create or replace function public.reject_history_rewrite()
returns trigger
language plpgsql
as $$
begin
  raise exception 'request_event is append-only';
end;
$$;

drop trigger if exists request_event_no_update on public.request_event;
create trigger request_event_no_update
  before update or delete on public.request_event
  for each row execute function public.reject_history_rewrite();

-- ---------------------------------------------------------------------------
-- Assignment history, so a handover is visible rather than implied.
-- ---------------------------------------------------------------------------
create table if not exists public.staff_assignment (
  id               bigint generated always as identity primary key,
  request_id       uuid        not null references public.service_request (id) on delete cascade,
  assignee_id      uuid        references auth.users (id),
  assigned_by      uuid        not null references auth.users (id),
  assigned_at      timestamptz not null default now()
);

create index if not exists staff_assignment_request_idx
  on public.staff_assignment (request_id, assigned_at desc);

alter table public.staff_assignment enable row level security;
alter table public.staff_assignment force row level security;

create policy staff_assignment_select_staff
  on public.staff_assignment for select
  using (exists (
    select 1 from public.service_request r
     where r.id = staff_assignment.request_id
       and public.is_clinical_staff(r.organization_id)
  ));

drop trigger if exists service_request_touch on public.service_request;
create trigger service_request_touch
  before update on public.service_request
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- The only legal way to move a request.
--
-- One transaction: check the actor, check the transition, write the row and
-- its history together. security definer so it can write tables that have no
-- insert or update policy, and search_path is pinned so it cannot be
-- redirected. It never trusts a caller-supplied actor — auth.uid() decides.
-- ---------------------------------------------------------------------------
create or replace function public.transition_service_request(
  p_request_id uuid,
  p_to_status  text,
  p_note       text default null
)
returns public.service_request
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_request  public.service_request;
  v_actor    uuid := auth.uid();
  v_kind     text;
  v_allowed  boolean;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select * into v_request from public.service_request where id = p_request_id for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;

  if v_request.patient_id = v_actor then
    v_kind := 'patient';
  elsif public.is_clinical_staff(v_request.organization_id) then
    v_kind := 'staff';
  else
    -- Same answer as a request that does not exist.
    raise exception 'request not found' using errcode = 'P0002';
  end if;

  v_allowed := case
    when v_kind = 'staff' then case v_request.status
      when 'SUBMITTED'   then p_to_status in ('IN_PROGRESS','NEEDS_INFO','REJECTED')
      when 'NEEDS_INFO'  then p_to_status in ('IN_PROGRESS','REJECTED')
      when 'IN_PROGRESS' then p_to_status in ('READY','NEEDS_INFO','REJECTED')
      when 'READY'       then p_to_status in ('COMPLETED','IN_PROGRESS')
      else false end
    when v_kind = 'patient' then case v_request.status
      when 'SUBMITTED'  then p_to_status = 'CANCELLED'
      when 'NEEDS_INFO' then p_to_status in ('SUBMITTED','CANCELLED')
      else false end
    else false
  end;

  if not v_allowed then
    raise exception 'transition % -> % is not allowed for %',
      v_request.status, p_to_status, v_kind using errcode = '22023';
  end if;

  -- Transitions that exist to explain something must actually explain it.
  if p_to_status in ('NEEDS_INFO','REJECTED') and coalesce(btrim(p_note), '') = '' then
    raise exception 'a note is required for %', p_to_status using errcode = '22023';
  end if;

  insert into public.request_event (request_id, from_status, to_status, actor_kind, actor_user_id, note)
  values (p_request_id, v_request.status, p_to_status, v_kind, v_actor, nullif(btrim(p_note), ''));

  update public.service_request
     set status = p_to_status,
         -- Picking a request up assigns it, unless someone already holds it.
         assignee_id = case
           when v_kind = 'staff' and p_to_status = 'IN_PROGRESS' and assignee_id is null
             then v_actor
           else assignee_id
         end
   where id = p_request_id
  returning * into v_request;

  return v_request;
end;
$$;

revoke all on function public.transition_service_request(uuid, text, text) from public;
grant execute on function public.transition_service_request(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Assigning a request to a member of staff.
-- ---------------------------------------------------------------------------
create or replace function public.assign_service_request(
  p_request_id uuid,
  p_assignee   uuid
)
returns public.service_request
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_request public.service_request;
  v_actor   uuid := auth.uid();
begin
  select * into v_request from public.service_request where id = p_request_id for update;
  if not found or not public.is_clinical_staff(v_request.organization_id) then
    raise exception 'request not found' using errcode = 'P0002';
  end if;

  -- Only somebody who actually works at this pharmacy can hold a request.
  if p_assignee is not null and not exists (
    select 1 from public.staff_membership sm
     where sm.user_id = p_assignee
       and sm.organization_id = v_request.organization_id
       and sm.is_active
       and sm.role in ('pharmacist','technician')
  ) then
    raise exception 'that person is not active staff here' using errcode = '22023';
  end if;

  insert into public.staff_assignment (request_id, assignee_id, assigned_by)
  values (p_request_id, p_assignee, v_actor);

  update public.service_request set assignee_id = p_assignee
   where id = p_request_id returning * into v_request;

  return v_request;
end;
$$;

revoke all on function public.assign_service_request(uuid, uuid) from public;
grant execute on function public.assign_service_request(uuid, uuid) to authenticated;

grant select on public.service_request, public.request_event, public.staff_assignment
  to authenticated;
