-- Medixly — vaccine booking in real tables (phase 1 of the vaccine plan).
--
-- Replaces the single JSON "vaccine book" (0010) with one row per vaccine,
-- clinic session, pool entry, vial group, direct booking and waitlist entry.
-- Every change runs in a database function that first locks the vaccine's
-- row, so "first to submit wins" holds even when several servers answer at
-- once. The rules are the owner's (vaccine decision tree, 2026-09-26):
--
--   * A pool proposes a clinic day as soon as it fills, or at the cutoff
--     24 hours before the next clinic day, whoever is in it (even 1 or 2).
--   * Each proposed patient has 24 hours to reply, never past clinic opening.
--   * Decline, change, no reply and cancel-after-confirm all refill the spot
--     from the pool, first in first out; a newcomer takes an open spot.
--   * Direct vaccines: pick a day, confirmed at once, within the daily limit
--     and total stock. Flu High Dose needs a 65+ confirmation.
--   * The pharmacist records Given or No-show.
--
-- All times are the pharmacy's local time (America/Toronto).

-- ---------------------------------------------------------------------------
-- Time. vx_now() can be pinned in tests with the medixly.now setting; API
-- roles cannot set it.
-- ---------------------------------------------------------------------------
create or replace function public.vx_now()
returns timestamptz
language sql
stable
set search_path = public, pg_catalog
as $$
  select coalesce(nullif(current_setting('medixly.now', true), '')::timestamptz, now());
$$;

create or replace function public.vx_tz()
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$ select 'America/Toronto'::text $$;

create or replace function public.vx_today()
returns date
language sql
stable
set search_path = public, pg_catalog
as $$ select (public.vx_now() at time zone public.vx_tz())::date $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.vaccine (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organization (id) on delete cascade,
  code                  text not null check (code ~ '^[a-z0-9-]{2,40}$'),
  name                  text not null check (length(btrim(name)) between 1 and 80),
  model                 text not null check (model in ('pool', 'direct')),
  grp                   text not null check (grp in ('covid', 'flu')),
  doses_per_vial        int  not null check (doses_per_vial between 1 and 20),
  available             boolean not null default true,
  vial_count            int  not null default 0 check (vial_count between 0 and 500),
  used_vials            int  not null default 0 check (used_vials >= 0),
  total_doses           int  not null default 0 check (total_doses between 0 and 10000),
  used_doses            int  not null default 0 check (used_doses >= 0),
  doses_per_clinic_day  int  not null default 0 check (doses_per_clinic_day between 0 and 500),
  requires_senior       boolean not null default false,
  sort                  int  not null default 0,
  unique (organization_id, code)
);

create table if not exists public.clinic_weekday (
  organization_id  uuid     not null references public.organization (id) on delete cascade,
  weekday          smallint not null check (weekday between 1 and 7), -- ISO: 1 = Monday
  enabled          boolean  not null default false,
  primary key (organization_id, weekday)
);

create table if not exists public.clinic_session (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid     not null references public.organization (id) on delete cascade,
  weekday          smallint not null check (weekday between 1 and 7),
  starts           time     not null,
  ends             time     not null,
  check (ends > starts)
);

create index if not exists clinic_session_day_idx on public.clinic_session (organization_id, weekday, starts);

create table if not exists public.vaccine_vial_group (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organization (id) on delete cascade,
  vaccine_id       uuid not null references public.vaccine (id) on delete cascade,
  vial_number      int  not null,
  clinic_date      date not null,
  capacity         int  not null,
  status           text not null default 'proposed'
                   check (status in ('proposed', 'ready', 'cancelled', 'completed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.vaccine_pool_entry (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organization (id) on delete cascade,
  vaccine_id       uuid not null references public.vaccine (id) on delete cascade,
  patient_id       uuid references public.patient_profile (id) on delete set null,
  name             text not null check (length(name) between 1 and 120),
  email            text not null check (length(email) between 3 and 200),
  phone            text not null check (length(phone) between 7 and 40),
  consent_given    boolean not null,
  token            text not null unique,
  status           text not null default 'in-pool'
                   check (status in ('in-pool', 'proposed', 'confirmed', 'declined', 'changed', 'expired', 'cancelled')),
  vial_group_id    uuid references public.vaccine_vial_group (id) on delete set null,
  queued_at        timestamptz not null,
  proposed_at      timestamptz,
  respond_by       timestamptz,
  responded_at     timestamptz,
  attendance       text check (attendance in ('given', 'no-show')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists vaccine_pool_queue_idx on public.vaccine_pool_entry (vaccine_id, status, queued_at);
create index if not exists vaccine_pool_group_idx on public.vaccine_pool_entry (vial_group_id);
create index if not exists vaccine_pool_patient_idx on public.vaccine_pool_entry (patient_id);

create table if not exists public.vaccine_booking (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organization (id) on delete cascade,
  vaccine_id       uuid not null references public.vaccine (id) on delete cascade,
  patient_id       uuid references public.patient_profile (id) on delete set null,
  name             text not null check (length(name) between 1 and 120),
  email            text not null check (length(email) between 3 and 200),
  phone            text not null check (length(phone) between 7 and 40),
  consent_given    boolean not null,
  clinic_date      date not null,
  code             text not null,
  token            text not null unique,
  status           text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  attendance       text check (attendance in ('given', 'no-show')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists vaccine_booking_day_idx on public.vaccine_booking (vaccine_id, clinic_date, status);
create index if not exists vaccine_booking_patient_idx on public.vaccine_booking (patient_id);

create table if not exists public.vaccine_waitlist (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organization (id) on delete cascade,
  vaccine_id       uuid not null references public.vaccine (id) on delete cascade,
  patient_id       uuid references public.patient_profile (id) on delete set null,
  name             text not null check (length(name) between 1 and 120),
  email            text not null check (length(email) between 3 and 200),
  phone            text not null check (length(phone) between 7 and 40),
  token            text not null unique,
  status           text not null default 'waiting' check (status in ('waiting', 'booked', 'removed')),
  notified_at      timestamptz,
  closed_at        timestamptz,
  created_at       timestamptz not null default now()
);

create unique index if not exists vaccine_waitlist_once_idx
  on public.vaccine_waitlist (vaccine_id, lower(email)) where status = 'waiting';

-- Outbox for patient messages. Phase 4 delivers them; until then they are
-- saved for the pharmacy and nothing claims they were sent.
create table if not exists public.vaccine_notice (
  id               bigint generated always as identity primary key,
  organization_id  uuid not null references public.organization (id) on delete cascade,
  kind             text not null,
  to_email         text not null,
  patient_name     text not null,
  vaccine_id       uuid references public.vaccine (id) on delete cascade,
  clinic_date      date,
  detail           jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz
);

create index if not exists vaccine_notice_org_idx on public.vaccine_notice (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security. Reads only; every write goes through the functions.
-- ---------------------------------------------------------------------------
alter table public.vaccine enable row level security;
alter table public.vaccine force row level security;
alter table public.clinic_weekday enable row level security;
alter table public.clinic_weekday force row level security;
alter table public.clinic_session enable row level security;
alter table public.clinic_session force row level security;
alter table public.vaccine_vial_group enable row level security;
alter table public.vaccine_vial_group force row level security;
alter table public.vaccine_pool_entry enable row level security;
alter table public.vaccine_pool_entry force row level security;
alter table public.vaccine_booking enable row level security;
alter table public.vaccine_booking force row level security;
alter table public.vaccine_waitlist enable row level security;
alter table public.vaccine_waitlist force row level security;
alter table public.vaccine_notice enable row level security;
alter table public.vaccine_notice force row level security;

-- The catalogue and clinic hours: the pharmacy's patients and staff.
create or replace function public.vx_member_of(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.patient_profile p where p.id = auth.uid() and p.organization_id = p_org)
      or public.is_clinical_staff(p_org);
$$;

create policy vaccine_select on public.vaccine for select using (public.vx_member_of(organization_id));
create policy clinic_weekday_select on public.clinic_weekday for select using (public.vx_member_of(organization_id));
create policy clinic_session_select on public.clinic_session for select using (public.vx_member_of(organization_id));

-- A patient's own records; the pharmacy's clinical staff see their own pharmacy's.
create policy vaccine_pool_entry_select on public.vaccine_pool_entry for select
  using (patient_id = (select auth.uid()) or public.is_clinical_staff(organization_id));
create policy vaccine_booking_select on public.vaccine_booking for select
  using (patient_id = (select auth.uid()) or public.is_clinical_staff(organization_id));
create policy vaccine_waitlist_select on public.vaccine_waitlist for select
  using (patient_id = (select auth.uid()) or public.is_clinical_staff(organization_id));
create policy vaccine_vial_group_select on public.vaccine_vial_group for select
  using (
    public.is_clinical_staff(organization_id)
    or exists (
      select 1 from public.vaccine_pool_entry e
       where e.vial_group_id = vaccine_vial_group.id and e.patient_id = (select auth.uid())
    )
  );
create policy vaccine_notice_select on public.vaccine_notice for select
  using (public.is_clinical_staff(organization_id));

-- Supabase grants visitors (anon) every new table by default; vaccine data is
-- for signed-in patients and staff only, so take that away explicitly.
revoke all on public.vaccine, public.clinic_weekday, public.clinic_session, public.vaccine_vial_group,
  public.vaccine_pool_entry, public.vaccine_booking, public.vaccine_waitlist, public.vaccine_notice
  from anon;
grant select on public.vaccine, public.clinic_weekday, public.clinic_session, public.vaccine_vial_group,
  public.vaccine_pool_entry, public.vaccine_booking, public.vaccine_waitlist, public.vaccine_notice
  to authenticated;

-- ---------------------------------------------------------------------------
-- Seed: the six vaccines and the opening clinic week, for every pharmacy.
-- ---------------------------------------------------------------------------
create or replace function public.vx_seed_organization(p_org uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.vaccine (organization_id, code, name, model, grp, doses_per_vial, available,
                              vial_count, total_doses, doses_per_clinic_day, requires_senior, sort)
  values
    (p_org, 'pfizer-vial',       'Pfizer (Vial)',              'pool',   'covid', 6, true,  5, 0,   0,  false, 1),
    (p_org, 'moderna-vial',      'Moderna (Vial)',             'pool',   'covid', 5, true,  3, 0,   0,  false, 2),
    (p_org, 'pfizer-prefilled',  'Pfizer (Pre-filled)',        'direct', 'covid', 1, false, 0, 0,   5,  false, 3),
    (p_org, 'moderna-prefilled', 'Moderna (Pre-filled)',       'direct', 'covid', 1, false, 0, 0,   5,  false, 4),
    (p_org, 'flu-standard',      'Flu Standard Dose',          'direct', 'flu',   1, true,  0, 100, 20, false, 5),
    (p_org, 'flu-high-dose',     'Flu High Dose (Senior 65+)', 'direct', 'flu',   1, true,  0, 50,  10, true,  6)
  on conflict (organization_id, code) do nothing;

  insert into public.clinic_weekday (organization_id, weekday, enabled)
  values (p_org, 1, true), (p_org, 2, true), (p_org, 3, true), (p_org, 4, false),
         (p_org, 5, true), (p_org, 6, false), (p_org, 7, false)
  on conflict do nothing;

  if not exists (select 1 from public.clinic_session where organization_id = p_org) then
    insert into public.clinic_session (organization_id, weekday, starts, ends) values
      (p_org, 1, '11:00', '13:00'),
      (p_org, 2, '11:00', '13:00'), (p_org, 2, '15:00', '18:00'),
      (p_org, 3, '09:00', '12:00'), (p_org, 3, '14:00', '17:00'), (p_org, 3, '18:00', '20:00'),
      (p_org, 5, '11:00', '13:00'), (p_org, 5, '15:00', '18:00');
  end if;
end;
$$;

create or replace function public.vx_seed_new_organization()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.vx_seed_organization(new.id);
  return new;
end;
$$;

drop trigger if exists organization_vaccine_seed on public.organization;
create trigger organization_vaccine_seed
  after insert on public.organization
  for each row execute function public.vx_seed_new_organization();

select public.vx_seed_organization(id) from public.organization;

-- ---------------------------------------------------------------------------
-- Clinic calendar helpers
-- ---------------------------------------------------------------------------
create or replace function public.vx_clinic_open(p_org uuid, p_date date)
returns timestamptz
language sql
stable
set search_path = public, pg_catalog
as $$
  select min((p_date + s.starts) at time zone public.vx_tz())
    from public.clinic_session s
    join public.clinic_weekday w on w.organization_id = s.organization_id and w.weekday = s.weekday
   where s.organization_id = p_org and w.enabled and s.weekday = extract(isodow from p_date)::int;
$$;

create or replace function public.vx_clinic_close(p_org uuid, p_date date)
returns timestamptz
language sql
stable
set search_path = public, pg_catalog
as $$
  select max((p_date + s.ends) at time zone public.vx_tz())
    from public.clinic_session s
    join public.clinic_weekday w on w.organization_id = s.organization_id and w.weekday = s.weekday
   where s.organization_id = p_org and w.enabled and s.weekday = extract(isodow from p_date)::int;
$$;

-- The first clinic day (within three weeks) that opens at or after p_earliest.
create or replace function public.vx_next_clinic(p_org uuid, p_earliest timestamptz)
returns date
language sql
stable
set search_path = public, pg_catalog
as $$
  select d::date
    from generate_series(public.vx_today(), public.vx_today() + 21, interval '1 day') as d
   where public.vx_clinic_open(p_org, d::date) >= p_earliest
   order by d
   limit 1;
$$;

create or replace function public.vx_new_token()
returns text
language sql
volatile
set search_path = public, pg_catalog
as $$ select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') $$;

create or replace function public.vx_patient_org()
returns uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(
    (select organization_id from public.patient_profile where id = auth.uid()),
    (select id from public.organization order by created_at limit 1)
  );
$$;

create or replace function public.vx_notice(
  p_org uuid, p_kind text, p_email text, p_name text, p_vaccine uuid, p_date date, p_detail jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  insert into public.vaccine_notice (organization_id, kind, to_email, patient_name, vaccine_id, clinic_date, detail)
  values (p_org, p_kind, p_email, p_name, p_vaccine, p_date, p_detail);
$$;

create or replace function public.vx_audit(p_org uuid, p_role text, p_action text, p_table text, p_subject uuid)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  insert into public.audit_event (organization_id, actor_user_id, actor_role, action, subject_table, subject_id)
  values (p_org, auth.uid(), p_role, p_action, p_table, p_subject::text);
$$;

-- Normalised patient details, or an error message the patient can act on.
create or replace function public.vx_check_patient(p_name text, p_email text, p_phone text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
begin
  if p_name is null or length(btrim(p_name)) not between 1 and 120 then return 'Enter your name.'; end if;
  if p_email is null or lower(btrim(p_email)) !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(p_email) > 200 then
    return 'Enter an email address.';
  end if;
  if p_phone is null or length(regexp_replace(p_phone, '\D', '', 'g')) not between 10 and 15 then
    return 'Enter a phone number.';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Availability
-- ---------------------------------------------------------------------------
create or replace function public.vx_day_open_doses(p_vaccine public.vaccine, p_date date)
returns int
language sql
stable
set search_path = public, pg_catalog
as $$
  select case
    when not p_vaccine.available or p_vaccine.model <> 'direct' then 0
    when p_date < public.vx_today() or p_date > public.vx_today() + 13 then 0
    when public.vx_clinic_close(p_vaccine.organization_id, p_date) is null then 0
    when public.vx_clinic_close(p_vaccine.organization_id, p_date) <= public.vx_now() then 0
    else greatest(least(
      p_vaccine.doses_per_clinic_day - (
        select count(*)::int from public.vaccine_booking b
         where b.vaccine_id = p_vaccine.id and b.clinic_date = p_date and b.status = 'confirmed'
      ),
      p_vaccine.total_doses - p_vaccine.used_doses
    ), 0)
  end;
$$;

create or replace function public.vx_needs_waitlist(p_vaccine public.vaccine)
returns boolean
language sql
stable
set search_path = public, pg_catalog
as $$
  select case
    when not p_vaccine.available then true
    when p_vaccine.model = 'pool' then p_vaccine.vial_count - p_vaccine.used_vials <= 0
    when p_vaccine.total_doses - p_vaccine.used_doses <= 0 then true
    else not exists (
      select 1 from generate_series(public.vx_today(), public.vx_today() + 13, interval '1 day') d
       where public.vx_day_open_doses(p_vaccine, d::date) > 0
    )
  end;
$$;

-- ---------------------------------------------------------------------------
-- Pool mechanics (internal; the caller holds the vaccine lock)
-- ---------------------------------------------------------------------------
create or replace function public.vx_group_refresh(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_group   public.vaccine_vial_group;
  v_pending int;
  v_active  int;
begin
  select * into v_group from public.vaccine_vial_group where id = p_group;
  if not found or v_group.status in ('cancelled', 'completed') then return; end if;

  select count(*) filter (where status = 'proposed'),
         count(*) filter (where status in ('proposed', 'confirmed'))
    into v_pending, v_active
    from public.vaccine_pool_entry where vial_group_id = p_group;

  if v_active = 0 then
    -- Nobody left on this vial: it was never opened, so it goes back to stock.
    update public.vaccine_vial_group set status = 'cancelled', updated_at = public.vx_now() where id = p_group;
    update public.vaccine set used_vials = greatest(used_vials - 1, 0) where id = v_group.vaccine_id;
  else
    update public.vaccine_vial_group
       set status = case when v_pending > 0 then 'proposed' else 'ready' end, updated_at = public.vx_now()
     where id = p_group;
  end if;
end;
$$;

-- Offers a clinic day to one pool entry.
create or replace function public.vx_propose(p_entry uuid, p_group uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_group public.vaccine_vial_group;
  v_entry public.vaccine_pool_entry;
  v_open  timestamptz;
begin
  select * into v_group from public.vaccine_vial_group where id = p_group;
  v_open := public.vx_clinic_open(v_group.organization_id, v_group.clinic_date);
  update public.vaccine_pool_entry
     set status = 'proposed', vial_group_id = p_group, proposed_at = public.vx_now(),
         respond_by = least(public.vx_now() + interval '24 hours', v_open), updated_at = public.vx_now()
   where id = p_entry
  returning * into v_entry;
  perform public.vx_notice(v_entry.organization_id, 'proposal', v_entry.email, v_entry.name,
                           v_entry.vaccine_id, v_group.clinic_date,
                           jsonb_build_object('token', v_entry.token));
end;
$$;

-- Forms one vial group for p_date from the first entries in the pool.
create or replace function public.vx_form_group(p_vaccine uuid, p_date date, p_queued_before timestamptz)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_vaccine public.vaccine;
  v_group   uuid;
  v_entry   record;
begin
  select * into v_vaccine from public.vaccine where id = p_vaccine;
  if v_vaccine.vial_count - v_vaccine.used_vials <= 0 then return null; end if;
  if not exists (
    select 1 from public.vaccine_pool_entry
     where vaccine_id = p_vaccine and status = 'in-pool' and queued_at <= p_queued_before
  ) then
    return null;
  end if;

  insert into public.vaccine_vial_group (organization_id, vaccine_id, vial_number, clinic_date, capacity, created_at, updated_at)
  values (v_vaccine.organization_id, p_vaccine,
          (select count(*) + 1 from public.vaccine_vial_group where vaccine_id = p_vaccine),
          p_date, v_vaccine.doses_per_vial, public.vx_now(), public.vx_now())
  returning id into v_group;

  update public.vaccine set used_vials = used_vials + 1 where id = p_vaccine;

  for v_entry in
    select id from public.vaccine_pool_entry
     where vaccine_id = p_vaccine and status = 'in-pool' and queued_at <= p_queued_before
     order by queued_at, id
     limit v_vaccine.doses_per_vial
  loop
    perform public.vx_propose(v_entry.id, v_group);
  end loop;
  return v_group;
end;
$$;

-- A full pool is proposed the next clinic day that leaves 24 hours to reply.
create or replace function public.vx_fill_full_pools(p_vaccine uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_vaccine public.vaccine;
  v_date    date;
begin
  loop
    select * into v_vaccine from public.vaccine where id = p_vaccine;
    exit when v_vaccine.model <> 'pool' or not v_vaccine.available
           or v_vaccine.vial_count - v_vaccine.used_vials <= 0;
    exit when (select count(*) from public.vaccine_pool_entry
                where vaccine_id = p_vaccine and status = 'in-pool') < v_vaccine.doses_per_vial;
    v_date := public.vx_next_clinic(v_vaccine.organization_id, public.vx_now() + interval '24 hours');
    exit when v_date is null;
    exit when public.vx_form_group(p_vaccine, v_date, 'infinity'::timestamptz) is null;
  end loop;
end;
$$;

-- Refills open spots in a group from the pool, first in first out.
create or replace function public.vx_refill(p_group uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_group  public.vaccine_vial_group;
  v_active int;
  v_next   uuid;
begin
  select * into v_group from public.vaccine_vial_group where id = p_group;
  if not found or v_group.status in ('cancelled', 'completed') then return; end if;
  if public.vx_clinic_open(v_group.organization_id, v_group.clinic_date) <= public.vx_now() then return; end if;

  loop
    select count(*) into v_active from public.vaccine_pool_entry
     where vial_group_id = p_group and status in ('proposed', 'confirmed');
    exit when v_active >= v_group.capacity;
    select id into v_next from public.vaccine_pool_entry
     where vaccine_id = v_group.vaccine_id and status = 'in-pool'
     order by queued_at, id limit 1;
    exit when v_next is null;
    perform public.vx_propose(v_next, p_group);
  end loop;
end;
$$;

-- A spot a newcomer can take straight away: a group still before its clinic,
-- with fewer active members than doses. Earliest clinic day first.
create or replace function public.vx_open_spot(p_vaccine uuid)
returns uuid
language sql
stable
set search_path = public, pg_catalog
as $$
  select g.id
    from public.vaccine_vial_group g
   where g.vaccine_id = p_vaccine
     and g.status in ('proposed', 'ready')
     and public.vx_clinic_open(g.organization_id, g.clinic_date) > public.vx_now() + interval '1 hour'
     and (select count(*) from public.vaccine_pool_entry e
           where e.vial_group_id = g.id and e.status in ('proposed', 'confirmed')) < g.capacity
   order by g.clinic_date, g.created_at
   limit 1;
$$;

create or replace function public.vx_mark_waitlist_booked(p_vaccine uuid, p_email text)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  update public.vaccine_waitlist set status = 'booked', closed_at = public.vx_now()
   where vaccine_id = p_vaccine and lower(email) = lower(p_email) and status = 'waiting';
$$;

create or replace function public.vx_notify_waitlist(p_vaccine uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row record;
begin
  for v_row in
    update public.vaccine_waitlist set notified_at = public.vx_now()
     where vaccine_id = p_vaccine and status = 'waiting'
    returning organization_id, email, name, vaccine_id
  loop
    perform public.vx_notice(v_row.organization_id, 'waitlist-open', v_row.email, v_row.name, v_row.vaccine_id, null);
  end loop;
end;
$$;

create or replace function public.vx_lock_vaccine(p_org uuid, p_code text)
returns public.vaccine
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_vaccine public.vaccine;
begin
  select * into v_vaccine from public.vaccine where organization_id = p_org and code = p_code for update;
  if not found then
    raise exception 'That vaccine is not on the list.' using errcode = 'P0002';
  end if;
  return v_vaccine;
end;
$$;

-- ---------------------------------------------------------------------------
-- Patient commands
-- ---------------------------------------------------------------------------
create or replace function public.vaccine_join_pool(
  p_vaccine text, p_name text, p_email text, p_phone text, p_consent boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org     uuid := public.vx_patient_org();
  v_vaccine public.vaccine;
  v_problem text;
  v_email   text := lower(btrim(p_email));
  v_entry   public.vaccine_pool_entry;
  v_spot    uuid;
  v_count   int;
begin
  v_vaccine := public.vx_lock_vaccine(v_org, p_vaccine);
  if v_vaccine.model <> 'pool' then raise exception 'Choose a vial vaccine.' using errcode = '22023'; end if;
  v_problem := public.vx_check_patient(p_name, v_email, p_phone);
  if v_problem is not null then raise exception '%', v_problem using errcode = '22023'; end if;
  if not coalesce(p_consent, false) then
    raise exception 'Consent is required before booking.' using errcode = '22023';
  end if;
  if public.vx_needs_waitlist(v_vaccine) then
    raise exception 'This vaccine is on the waitlist.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.vaccine_pool_entry e
      left join public.vaccine_vial_group g on g.id = e.vial_group_id
     where e.vaccine_id = v_vaccine.id and lower(e.email) = v_email
       and (e.status in ('in-pool', 'proposed') or (e.status = 'confirmed' and g.clinic_date >= public.vx_today()))
       and lower(e.name) = lower(btrim(p_name))
  ) then
    raise exception 'You''re already in this pool.' using errcode = '23505';
  end if;

  insert into public.vaccine_pool_entry (organization_id, vaccine_id, patient_id, name, email, phone,
                                         consent_given, token, queued_at, created_at, updated_at)
  values (v_org, v_vaccine.id, auth.uid(), btrim(p_name), v_email, btrim(p_phone), true,
          public.vx_new_token(), public.vx_now(), public.vx_now(), public.vx_now())
  returning * into v_entry;

  perform public.vx_mark_waitlist_booked(v_vaccine.id, v_email);

  v_spot := public.vx_open_spot(v_vaccine.id);
  if v_spot is not null then
    perform public.vx_propose(v_entry.id, v_spot);
    perform public.vx_group_refresh(v_spot);
  else
    perform public.vx_fill_full_pools(v_vaccine.id);
  end if;

  select * into v_entry from public.vaccine_pool_entry where id = v_entry.id;
  select count(*) into v_count from public.vaccine_pool_entry where vaccine_id = v_vaccine.id and status = 'in-pool';
  if v_entry.status = 'in-pool' then
    perform public.vx_notice(v_org, 'joined-pool', v_entry.email, v_entry.name, v_vaccine.id, null,
                             jsonb_build_object('pool_count', v_count));
  end if;
  perform public.vx_audit(v_org, 'patient', 'vaccine.pool_joined', 'vaccine_pool_entry', v_entry.id);

  return jsonb_build_object('id', v_entry.id, 'token', v_entry.token, 'status', v_entry.status,
                            'pool_count', v_count, 'capacity', v_vaccine.doses_per_vial);
end;
$$;

create or replace function public.vaccine_respond(p_token text, p_choice text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_entry   public.vaccine_pool_entry;
  v_vaccine public.vaccine;
  v_group   public.vaccine_vial_group;
  v_moved   public.vaccine_pool_entry;
  v_count   int;
begin
  if p_choice not in ('confirm', 'decline', 'change') then
    raise exception 'Choose confirm, change or decline.' using errcode = '22023';
  end if;
  select * into v_entry from public.vaccine_pool_entry where token = p_token;
  if not found then raise exception 'This response link is not active.' using errcode = 'P0002'; end if;
  select * into v_vaccine from public.vaccine where id = v_entry.vaccine_id for update;
  select * into v_entry from public.vaccine_pool_entry where id = v_entry.id;

  if v_entry.status <> 'proposed' or v_entry.respond_by <= public.vx_now() then
    raise exception 'This response link is not active.' using errcode = 'P0002';
  end if;
  select * into v_group from public.vaccine_vial_group where id = v_entry.vial_group_id;

  if p_choice = 'confirm' then
    update public.vaccine_pool_entry set status = 'confirmed', responded_at = public.vx_now(), updated_at = public.vx_now()
     where id = v_entry.id;
    perform public.vx_group_refresh(v_group.id);
    perform public.vx_notice(v_entry.organization_id, 'confirmed', v_entry.email, v_entry.name,
                             v_entry.vaccine_id, v_group.clinic_date);
    perform public.vx_audit(v_entry.organization_id, 'patient', 'vaccine.confirmed', 'vaccine_pool_entry', v_entry.id);
    return jsonb_build_object('status', 'confirmed', 'clinic_date', v_group.clinic_date);
  end if;

  update public.vaccine_pool_entry
     set status = case when p_choice = 'decline' then 'declined' else 'changed' end,
         responded_at = public.vx_now(), updated_at = public.vx_now()
   where id = v_entry.id;

  if p_choice = 'change' then
    -- Back of the queue for the next vial; the same person, a new place in line.
    insert into public.vaccine_pool_entry (organization_id, vaccine_id, patient_id, name, email, phone,
                                           consent_given, token, queued_at, created_at, updated_at)
    values (v_entry.organization_id, v_entry.vaccine_id, v_entry.patient_id, v_entry.name, v_entry.email,
            v_entry.phone, v_entry.consent_given, public.vx_new_token(),
            public.vx_now() + interval '1 microsecond', public.vx_now(), public.vx_now())
    returning * into v_moved;
  end if;

  -- The spot goes to someone already waiting, never straight back to the mover.
  if v_moved.id is not null then
    update public.vaccine_pool_entry set status = 'cancelled' where id = v_moved.id;
  end if;
  perform public.vx_refill(v_group.id);
  if v_moved.id is not null then
    update public.vaccine_pool_entry set status = 'in-pool' where id = v_moved.id;
  end if;
  perform public.vx_group_refresh(v_group.id);
  perform public.vx_fill_full_pools(v_entry.vaccine_id);

  select count(*) into v_count from public.vaccine_pool_entry where vaccine_id = v_entry.vaccine_id and status = 'in-pool';
  perform public.vx_notice(v_entry.organization_id, case when p_choice = 'decline' then 'declined' else 'changed' end,
                           v_entry.email, v_entry.name, v_entry.vaccine_id, null,
                           jsonb_build_object('pool_count', v_count));
  perform public.vx_audit(v_entry.organization_id, 'patient',
                          case when p_choice = 'decline' then 'vaccine.declined' else 'vaccine.changed' end,
                          'vaccine_pool_entry', v_entry.id);
  return jsonb_build_object('status', case when p_choice = 'decline' then 'declined' else 'changed' end,
                            'token', v_moved.token, 'pool_count', v_count);
end;
$$;

-- Leaves the pool before it fills, or cancels a confirmed day before the clinic opens.
create or replace function public.vaccine_cancel_pool_entry(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_entry public.vaccine_pool_entry;
  v_group public.vaccine_vial_group;
begin
  select * into v_entry from public.vaccine_pool_entry where token = p_token;
  if not found then raise exception 'This booking is not active.' using errcode = 'P0002'; end if;
  perform 1 from public.vaccine where id = v_entry.vaccine_id for update;
  select * into v_entry from public.vaccine_pool_entry where id = v_entry.id;
  select * into v_group from public.vaccine_vial_group where id = v_entry.vial_group_id;

  if v_entry.status not in ('in-pool', 'proposed', 'confirmed')
     or (v_group.id is not null and public.vx_clinic_open(v_group.organization_id, v_group.clinic_date) <= public.vx_now()) then
    raise exception 'This booking can no longer be cancelled.' using errcode = 'P0002';
  end if;

  update public.vaccine_pool_entry set status = 'cancelled', responded_at = public.vx_now(), updated_at = public.vx_now()
   where id = v_entry.id;
  if v_group.id is not null then
    perform public.vx_refill(v_group.id);
    perform public.vx_group_refresh(v_group.id);
  end if;
  perform public.vx_notice(v_entry.organization_id, 'cancelled', v_entry.email, v_entry.name, v_entry.vaccine_id,
                           v_group.clinic_date);
  perform public.vx_audit(v_entry.organization_id, 'patient', 'vaccine.cancelled', 'vaccine_pool_entry', v_entry.id);
  return jsonb_build_object('status', 'cancelled');
end;
$$;

create or replace function public.vaccine_book_direct(
  p_vaccine text, p_date date, p_name text, p_email text, p_phone text, p_consent boolean,
  p_senior_confirmed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org     uuid := public.vx_patient_org();
  v_vaccine public.vaccine;
  v_problem text;
  v_email   text := lower(btrim(p_email));
  v_booking public.vaccine_booking;
begin
  v_vaccine := public.vx_lock_vaccine(v_org, p_vaccine);
  if v_vaccine.model <> 'direct' then raise exception 'Choose a walk-in vaccine.' using errcode = '22023'; end if;
  v_problem := public.vx_check_patient(p_name, v_email, p_phone);
  if v_problem is not null then raise exception '%', v_problem using errcode = '22023'; end if;
  if not coalesce(p_consent, false) then
    raise exception 'Consent is required before booking.' using errcode = '22023';
  end if;
  if v_vaccine.requires_senior and not coalesce(p_senior_confirmed, false) then
    raise exception 'This vaccine is for people 65 or older.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.vaccine_booking
     where vaccine_id = v_vaccine.id and lower(email) = v_email and lower(name) = lower(btrim(p_name))
       and status = 'confirmed' and clinic_date >= public.vx_today()
  ) then
    raise exception 'You already have this vaccine booked.' using errcode = '23505';
  end if;
  if public.vx_day_open_doses(v_vaccine, p_date) <= 0 then
    raise exception 'No doses are left for that day. Choose another day.' using errcode = '22023';
  end if;

  insert into public.vaccine_booking (organization_id, vaccine_id, patient_id, name, email, phone, consent_given,
                                      clinic_date, code, token, created_at, updated_at)
  values (v_org, v_vaccine.id, auth.uid(), btrim(p_name), v_email, btrim(p_phone), true, p_date,
          upper(substr(regexp_replace(v_vaccine.code, '[^a-z]', '', 'g'), 1, 3)) || '-' ||
            (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
               from generate_series(1, 4)),
          public.vx_new_token(), public.vx_now(), public.vx_now())
  returning * into v_booking;

  update public.vaccine set used_doses = used_doses + 1 where id = v_vaccine.id;
  perform public.vx_mark_waitlist_booked(v_vaccine.id, v_email);
  perform public.vx_notice(v_org, 'booked', v_booking.email, v_booking.name, v_vaccine.id, p_date,
                           jsonb_build_object('code', v_booking.code));
  perform public.vx_audit(v_org, 'patient', 'vaccine.booked', 'vaccine_booking', v_booking.id);
  return jsonb_build_object('id', v_booking.id, 'token', v_booking.token, 'code', v_booking.code,
                            'clinic_date', p_date);
end;
$$;

create or replace function public.vaccine_cancel_booking(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_booking public.vaccine_booking;
  v_vaccine public.vaccine;
  v_before  boolean;
begin
  select * into v_booking from public.vaccine_booking where token = p_token;
  if not found then raise exception 'This booking is not active.' using errcode = 'P0002'; end if;
  select * into v_vaccine from public.vaccine where id = v_booking.vaccine_id for update;
  select * into v_booking from public.vaccine_booking where id = v_booking.id;
  if v_booking.status <> 'confirmed' or v_booking.clinic_date < public.vx_today() then
    raise exception 'This booking can no longer be cancelled.' using errcode = 'P0002';
  end if;
  v_before := public.vx_needs_waitlist(v_vaccine);
  update public.vaccine_booking set status = 'cancelled', updated_at = public.vx_now() where id = v_booking.id;
  update public.vaccine set used_doses = greatest(used_doses - 1, 0) where id = v_vaccine.id returning * into v_vaccine;
  if v_before and not public.vx_needs_waitlist(v_vaccine) then
    perform public.vx_notify_waitlist(v_vaccine.id);
  end if;
  perform public.vx_notice(v_booking.organization_id, 'cancelled', v_booking.email, v_booking.name,
                           v_booking.vaccine_id, v_booking.clinic_date);
  perform public.vx_audit(v_booking.organization_id, 'patient', 'vaccine.cancelled', 'vaccine_booking', v_booking.id);
  return jsonb_build_object('status', 'cancelled');
end;
$$;

create or replace function public.vaccine_join_waitlist(p_vaccine text, p_name text, p_email text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org     uuid := public.vx_patient_org();
  v_vaccine public.vaccine;
  v_problem text;
  v_email   text := lower(btrim(p_email));
  v_entry   public.vaccine_waitlist;
begin
  v_vaccine := public.vx_lock_vaccine(v_org, p_vaccine);
  v_problem := public.vx_check_patient(p_name, v_email, p_phone);
  if v_problem is not null then raise exception '%', v_problem using errcode = '22023'; end if;
  if not public.vx_needs_waitlist(v_vaccine) then
    raise exception 'This vaccine can be booked now.' using errcode = '22023';
  end if;
  if exists (select 1 from public.vaccine_waitlist where vaccine_id = v_vaccine.id and lower(email) = v_email and status = 'waiting') then
    raise exception 'You are already on this waitlist.' using errcode = '23505';
  end if;
  insert into public.vaccine_waitlist (organization_id, vaccine_id, patient_id, name, email, phone, token, created_at)
  values (v_org, v_vaccine.id, auth.uid(), btrim(p_name), v_email, btrim(p_phone), public.vx_new_token(), public.vx_now())
  returning * into v_entry;
  perform public.vx_notice(v_org, 'waitlist', v_entry.email, v_entry.name, v_vaccine.id, null,
                           jsonb_build_object('token', v_entry.token));
  return jsonb_build_object('id', v_entry.id, 'token', v_entry.token);
end;
$$;

create or replace function public.vaccine_leave_waitlist(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  update public.vaccine_waitlist set status = 'removed', closed_at = public.vx_now()
   where token = p_token and status = 'waiting';
  if not found then raise exception 'This waitlist link is not active.' using errcode = 'P0002'; end if;
  return jsonb_build_object('status', 'removed');
end;
$$;

-- ---------------------------------------------------------------------------
-- Pharmacist commands (active clinical staff of the vaccine's pharmacy)
-- ---------------------------------------------------------------------------
create or replace function public.vaccine_set_stock(
  p_vaccine text, p_available boolean, p_vial_count int, p_total_doses int, p_doses_per_day int
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org     uuid := (select organization_id from public.staff_membership where user_id = auth.uid() and is_active limit 1);
  v_vaccine public.vaccine;
  v_before  boolean;
  v_more    boolean;
begin
  if v_org is null or not public.is_clinical_staff(v_org) then
    raise exception 'Only pharmacy staff can change stock.' using errcode = '42501';
  end if;
  v_vaccine := public.vx_lock_vaccine(v_org, p_vaccine);
  if p_vial_count is null or p_vial_count < v_vaccine.used_vials or p_vial_count > 500 then
    raise exception 'Vial stock cannot be lower than the vials already opened.' using errcode = '22023';
  end if;
  if p_total_doses is null or p_total_doses < v_vaccine.used_doses or p_total_doses > 10000 then
    raise exception 'Dose stock cannot be lower than the doses already booked.' using errcode = '22023';
  end if;
  if p_doses_per_day is null or p_doses_per_day < 0 or p_doses_per_day > 500 then
    raise exception 'Enter a daily dose limit.' using errcode = '22023';
  end if;

  v_before := public.vx_needs_waitlist(v_vaccine);
  v_more := p_vial_count > v_vaccine.vial_count or p_total_doses > v_vaccine.total_doses
            or p_doses_per_day > v_vaccine.doses_per_clinic_day or (p_available and not v_vaccine.available);

  update public.vaccine
     set available = p_available, vial_count = p_vial_count, total_doses = p_total_doses,
         doses_per_clinic_day = p_doses_per_day
   where id = v_vaccine.id
  returning * into v_vaccine;

  perform public.vx_fill_full_pools(v_vaccine.id);
  select * into v_vaccine from public.vaccine where id = v_vaccine.id;
  if v_more and not public.vx_needs_waitlist(v_vaccine)
     and (v_before or exists (select 1 from public.vaccine_waitlist where vaccine_id = v_vaccine.id and status = 'waiting')) then
    perform public.vx_notify_waitlist(v_vaccine.id);
  end if;
  perform public.vx_audit(v_org, 'staff', 'vaccine.stock_changed', 'vaccine', v_vaccine.id);
end;
$$;

-- p_days: [{"weekday":1,"enabled":true,"sessions":[{"starts":"11:00","ends":"13:00"}]}, …] for all seven days.
create or replace function public.vaccine_set_schedule(p_days jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org     uuid := (select organization_id from public.staff_membership where user_id = auth.uid() and is_active limit 1);
  v_day     jsonb;
  v_session jsonb;
  v_vaccine public.vaccine;
  v_closed  uuid[];
begin
  if v_org is null or not public.is_clinical_staff(v_org) then
    raise exception 'Only pharmacy staff can change clinic hours.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) <> 7 then
    raise exception 'The clinic week is incomplete.' using errcode = '22023';
  end if;
  -- Lock every vaccine of the pharmacy: hours change what every one of them can offer.
  perform 1 from public.vaccine where organization_id = v_org for update;
  select array_agg(id) into v_closed from public.vaccine where organization_id = v_org and public.vx_needs_waitlist(vaccine);

  for v_day in select * from jsonb_array_elements(p_days) loop
    if (v_day ->> 'enabled')::boolean and jsonb_array_length(coalesce(v_day -> 'sessions', '[]'::jsonb)) = 0 then
      raise exception 'An open day needs at least one clinic session.' using errcode = '22023';
    end if;
  end loop;

  delete from public.clinic_session where organization_id = v_org;
  for v_day in select * from jsonb_array_elements(p_days) loop
    insert into public.clinic_weekday (organization_id, weekday, enabled)
    values (v_org, (v_day ->> 'weekday')::smallint, (v_day ->> 'enabled')::boolean)
    on conflict (organization_id, weekday) do update set enabled = excluded.enabled;
    for v_session in select * from jsonb_array_elements(coalesce(v_day -> 'sessions', '[]'::jsonb)) loop
      if (v_session ->> 'ends')::time <= (v_session ->> 'starts')::time then
        raise exception 'Each session must end after it starts.' using errcode = '22023';
      end if;
      insert into public.clinic_session (organization_id, weekday, starts, ends)
      values (v_org, (v_day ->> 'weekday')::smallint, (v_session ->> 'starts')::time, (v_session ->> 'ends')::time);
    end loop;
  end loop;

  for v_vaccine in select * from public.vaccine where organization_id = v_org loop
    perform public.vx_fill_full_pools(v_vaccine.id);
    if v_vaccine.id = any (coalesce(v_closed, '{}')) and not public.vx_needs_waitlist(v_vaccine) then
      perform public.vx_notify_waitlist(v_vaccine.id);
    end if;
  end loop;
  perform public.vx_audit(v_org, 'staff', 'vaccine.hours_changed', 'organization', v_org);
end;
$$;

create or replace function public.vaccine_record_attendance(p_kind text, p_id uuid, p_attendance text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org uuid;
begin
  if p_attendance not in ('given', 'no-show') then
    raise exception 'Choose Given or No-show.' using errcode = '22023';
  end if;
  if p_kind = 'pool' then
    select organization_id into v_org from public.vaccine_pool_entry where id = p_id and status = 'confirmed';
  elsif p_kind = 'booking' then
    select organization_id into v_org from public.vaccine_booking where id = p_id and status = 'confirmed';
  end if;
  if v_org is null or not public.is_clinical_staff(v_org) then
    raise exception 'That appointment was not found.' using errcode = 'P0002';
  end if;
  if p_kind = 'pool' then
    update public.vaccine_pool_entry set attendance = p_attendance, updated_at = public.vx_now() where id = p_id;
  else
    update public.vaccine_booking set attendance = p_attendance, updated_at = public.vx_now() where id = p_id;
  end if;
  perform public.vx_audit(v_org, 'staff', 'vaccine.attendance_recorded',
                          case when p_kind = 'pool' then 'vaccine_pool_entry' else 'vaccine_booking' end, p_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- The clock: replies that ran out, pool cutoffs, finished clinic days.
-- Scheduled every 15 minutes; safe to run at any time.
-- ---------------------------------------------------------------------------
create or replace function public.vaccine_tick()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row     record;
  v_vaccine public.vaccine;
  v_date    date;
  v_open    timestamptz;
  v_expired int := 0;
  v_formed  int := 0;
  v_closed  int := 0;
begin
  -- 1. No reply in time counts as a decline; the spot is refilled.
  for v_row in
    select e.id, e.vaccine_id, e.vial_group_id, e.organization_id, e.email, e.name
      from public.vaccine_pool_entry e
     where e.status = 'proposed' and e.respond_by <= public.vx_now()
     order by e.respond_by
  loop
    perform 1 from public.vaccine where id = v_row.vaccine_id for update;
    update public.vaccine_pool_entry set status = 'expired', updated_at = public.vx_now()
     where id = v_row.id and status = 'proposed';
    if found then
      v_expired := v_expired + 1;
      perform public.vx_notice(v_row.organization_id, 'timeout', v_row.email, v_row.name, v_row.vaccine_id, null);
      perform public.vx_refill(v_row.vial_group_id);
      perform public.vx_group_refresh(v_row.vial_group_id);
    end if;
  end loop;

  -- 2. Cutoff: 24 hours before the next clinic day, everyone who joined before
  --    then is proposed that day, even if the vial is not full.
  for v_vaccine in select * from public.vaccine where model = 'pool' and available loop
    perform 1 from public.vaccine where id = v_vaccine.id for update;
    v_date := public.vx_next_clinic(v_vaccine.organization_id, public.vx_now());
    continue when v_date is null;
    v_open := public.vx_clinic_open(v_vaccine.organization_id, v_date);
    continue when public.vx_now() < v_open - interval '24 hours';
    loop
      exit when public.vx_form_group(v_vaccine.id, v_date, v_open - interval '24 hours') is null;
      v_formed := v_formed + 1;
    end loop;
  end loop;

  -- 3. Clinic days that have ended: done if anyone confirmed, otherwise the
  --    vial was never opened and returns to stock.
  for v_row in
    select g.id, g.vaccine_id from public.vaccine_vial_group g
     where g.status in ('proposed', 'ready')
       and public.vx_clinic_close(g.organization_id, g.clinic_date) <= public.vx_now()
  loop
    perform 1 from public.vaccine where id = v_row.vaccine_id for update;
    if exists (select 1 from public.vaccine_pool_entry where vial_group_id = v_row.id and status = 'confirmed') then
      update public.vaccine_vial_group set status = 'completed', updated_at = public.vx_now() where id = v_row.id;
    else
      update public.vaccine_vial_group set status = 'cancelled', updated_at = public.vx_now() where id = v_row.id;
      update public.vaccine set used_vials = greatest(used_vials - 1, 0) where id = v_row.vaccine_id;
    end if;
    v_closed := v_closed + 1;
  end loop;

  return jsonb_build_object('expired', v_expired, 'groups_formed', v_formed, 'days_closed', v_closed);
end;
$$;

-- ---------------------------------------------------------------------------
-- Retention: vaccine records follow the pharmacy's closed-request period.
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
  v_vaccine  int;
  v_step     int;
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

    -- Vaccine records whose clinic day or closing is past the period.
    v_vaccine := 0;
    delete from public.vaccine_pool_entry e
     where e.organization_id = v_org.id
       and e.updated_at < now() - make_interval(days => v_org.closed_request_days)
       and e.status in ('declined', 'changed', 'expired', 'cancelled', 'confirmed')
       and not exists (select 1 from public.records_hold h where h.patient_id = e.patient_id and h.released_at is null);
    get diagnostics v_step = row_count; v_vaccine := v_vaccine + v_step;
    delete from public.vaccine_vial_group g
     where g.organization_id = v_org.id and g.status in ('completed', 'cancelled')
       and g.updated_at < now() - make_interval(days => v_org.closed_request_days)
       and not exists (select 1 from public.vaccine_pool_entry e where e.vial_group_id = g.id);
    get diagnostics v_step = row_count; v_vaccine := v_vaccine + v_step;
    delete from public.vaccine_booking b
     where b.organization_id = v_org.id
       and b.clinic_date < (now() - make_interval(days => v_org.closed_request_days))::date
       and not exists (select 1 from public.records_hold h where h.patient_id = b.patient_id and h.released_at is null);
    get diagnostics v_step = row_count; v_vaccine := v_vaccine + v_step;
    delete from public.vaccine_waitlist w
     where w.organization_id = v_org.id and w.status <> 'waiting'
       and w.closed_at < now() - make_interval(days => v_org.closed_request_days)
       and not exists (select 1 from public.records_hold h where h.patient_id = w.patient_id and h.released_at is null);
    get diagnostics v_step = row_count; v_vaccine := v_vaccine + v_step;
    delete from public.vaccine_notice n
     where n.organization_id = v_org.id
       and n.created_at < now() - make_interval(days => v_org.closed_request_days);
    get diagnostics v_step = row_count; v_vaccine := v_vaccine + v_step;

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
       and not exists (select 1 from public.vaccine_pool_entry e where e.patient_id = p.id)
       and not exists (select 1 from public.vaccine_booking b where b.patient_id = p.id)
       and not exists (select 1 from public.vaccine_waitlist w where w.patient_id = p.id)
       and not exists (select 1 from public.records_hold h where h.patient_id = p.id)
       and not exists (select 1 from public.staff_membership sm where sm.user_id = p.id);
    get diagnostics v_guests = row_count;

    insert into public.audit_event (organization_id, actor_role, action, subject_table, detail)
    values (v_org.id, 'system', 'retention.purged', 'organization',
            jsonb_build_object('chat_messages', v_messages, 'closed_requests', v_requests,
                               'empty_guests', v_guests, 'vaccine_records', v_vaccine));

    v_total := v_total || jsonb_build_object(
      'organization_id', v_org.id, 'chat_messages', v_messages,
      'closed_requests', v_requests, 'empty_guests', v_guests, 'vaccine_records', v_vaccine);
  end loop;

  perform set_config('medixly.retention_purge', 'off', true);
  return v_total;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants. Internal helpers are not reachable from the API at all.
-- ---------------------------------------------------------------------------
revoke all on function public.vx_now() from public, anon, authenticated;
revoke all on function public.vx_today() from public, anon, authenticated;
revoke all on function public.vx_member_of(uuid) from public, anon;
grant execute on function public.vx_member_of(uuid) to authenticated;
revoke all on function public.vx_seed_organization(uuid) from public, anon, authenticated;
revoke all on function public.vx_seed_new_organization() from public, anon, authenticated;
revoke all on function public.vx_clinic_open(uuid, date) from public, anon, authenticated;
revoke all on function public.vx_clinic_close(uuid, date) from public, anon, authenticated;
revoke all on function public.vx_next_clinic(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.vx_new_token() from public, anon, authenticated;
revoke all on function public.vx_patient_org() from public, anon, authenticated;
revoke all on function public.vx_notice(uuid, text, text, text, uuid, date, jsonb) from public, anon, authenticated;
revoke all on function public.vx_audit(uuid, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.vx_check_patient(text, text, text) from public, anon, authenticated;
revoke all on function public.vx_day_open_doses(public.vaccine, date) from public, anon, authenticated;
revoke all on function public.vx_needs_waitlist(public.vaccine) from public, anon, authenticated;
revoke all on function public.vx_group_refresh(uuid) from public, anon, authenticated;
revoke all on function public.vx_propose(uuid, uuid) from public, anon, authenticated;
revoke all on function public.vx_form_group(uuid, date, timestamptz) from public, anon, authenticated;
revoke all on function public.vx_fill_full_pools(uuid) from public, anon, authenticated;
revoke all on function public.vx_refill(uuid) from public, anon, authenticated;
revoke all on function public.vx_open_spot(uuid) from public, anon, authenticated;
revoke all on function public.vx_mark_waitlist_booked(uuid, text) from public, anon, authenticated;
revoke all on function public.vx_notify_waitlist(uuid) from public, anon, authenticated;
revoke all on function public.vx_lock_vaccine(uuid, text) from public, anon, authenticated;
revoke all on function public.vaccine_tick() from public, anon, authenticated;

revoke all on function public.vaccine_join_pool(text, text, text, text, boolean) from public, anon;
revoke all on function public.vaccine_respond(text, text) from public, anon;
revoke all on function public.vaccine_cancel_pool_entry(text) from public, anon;
revoke all on function public.vaccine_book_direct(text, date, text, text, text, boolean, boolean) from public, anon;
revoke all on function public.vaccine_cancel_booking(text) from public, anon;
revoke all on function public.vaccine_join_waitlist(text, text, text, text) from public, anon;
revoke all on function public.vaccine_leave_waitlist(text) from public, anon;
revoke all on function public.vaccine_set_stock(text, boolean, int, int, int) from public, anon;
revoke all on function public.vaccine_set_schedule(jsonb) from public, anon;
revoke all on function public.vaccine_record_attendance(text, uuid, text) from public, anon;

grant execute on function public.vaccine_join_pool(text, text, text, text, boolean) to authenticated, service_role;
grant execute on function public.vaccine_respond(text, text) to authenticated, service_role;
grant execute on function public.vaccine_cancel_pool_entry(text) to authenticated, service_role;
grant execute on function public.vaccine_book_direct(text, date, text, text, text, boolean, boolean) to authenticated, service_role;
grant execute on function public.vaccine_cancel_booking(text) to authenticated, service_role;
grant execute on function public.vaccine_join_waitlist(text, text, text, text) to authenticated, service_role;
grant execute on function public.vaccine_leave_waitlist(text) to authenticated, service_role;
grant execute on function public.vaccine_set_stock(text, boolean, int, int, int) to authenticated;
grant execute on function public.vaccine_set_schedule(jsonb) to authenticated;
grant execute on function public.vaccine_record_attendance(text, uuid, text) to authenticated;

-- Every 15 minutes where the scheduler exists (Supabase). Tests call it directly.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('medixly-vaccine-tick', '*/15 * * * *', 'select public.vaccine_tick()');
  end if;
end;
$$;
