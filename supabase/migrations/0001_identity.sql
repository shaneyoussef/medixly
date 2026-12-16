-- Medixly — identity and access foundation.
--
-- Deny by default: every table below enables Row Level Security and grants
-- nothing until an explicit policy allows it. A publishable key is not
-- authorization; these policies are the authorization.
--
-- Status: NOT YET APPLIED to any Supabase project. See docs/medixly/STATUS.md.

-- ---------------------------------------------------------------------------
-- Organization: the pharmacy. One row today; the column exists everywhere so
-- that additional pharmacies remain possible without reshaping the schema.
-- ---------------------------------------------------------------------------
create table if not exists public.organization (
  id           uuid primary key default gen_random_uuid(),
  name         text        not null check (length(btrim(name)) between 1 and 200),
  province     text        not null default 'ON',
  created_at   timestamptz not null default now()
);

alter table public.organization enable row level security;
alter table public.organization force row level security;

-- ---------------------------------------------------------------------------
-- Patient profile: one row per authenticated user, including guests, who are
-- real anonymous auth users rather than an unprotected side channel.
-- ---------------------------------------------------------------------------
create table if not exists public.patient_profile (
  id               uuid primary key references auth.users (id) on delete cascade,
  organization_id  uuid        not null references public.organization (id),
  -- Guests have a session and their own rows, but no verified identity.
  is_guest         boolean     not null default false,
  full_name        text        check (full_name is null or length(btrim(full_name)) between 1 and 200),
  date_of_birth    date        check (date_of_birth is null or date_of_birth <= current_date),
  phone_e164       text        check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email            text        check (email is null or position('@' in email) > 1),
  -- Set only once the channel is actually proven, never by typing it in a form.
  phone_verified_at timestamptz,
  email_verified_at timestamptz,
  preferred_pharmacist_id uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists patient_profile_org_idx on public.patient_profile (organization_id);

alter table public.patient_profile enable row level security;
alter table public.patient_profile force row level security;

-- A patient may read and correct only their own profile.
create policy patient_profile_select_own
  on public.patient_profile for select
  using (id = (select auth.uid()));

create policy patient_profile_update_own
  on public.patient_profile for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No insert or delete policy: rows are created by the signup trigger below and
-- removed only by deleting the auth user. Clients cannot forge either.

-- ---------------------------------------------------------------------------
-- Staff membership: pharmacy-side access, separate from clinical records.
-- ---------------------------------------------------------------------------
create table if not exists public.staff_membership (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid        not null references auth.users (id) on delete cascade,
  organization_id  uuid        not null references public.organization (id),
  -- clinical roles see patient records; 'config_admin' deliberately does not.
  role             text        not null check (role in ('pharmacist', 'technician', 'config_admin')),
  display_name     text        not null check (length(btrim(display_name)) between 1 and 200),
  credential       text,
  is_active        boolean     not null default true,
  created_at       timestamptz not null default now(),
  unique (user_id, organization_id)
);

create index if not exists staff_membership_org_idx on public.staff_membership (organization_id, is_active);

alter table public.staff_membership enable row level security;
alter table public.staff_membership force row level security;

create policy staff_membership_select_own
  on public.staff_membership for select
  using (user_id = (select auth.uid()));

-- Is the caller active clinical staff at this organization?
-- security definer so the check itself does not depend on the caller's own
-- read access, and search_path is pinned so it cannot be redirected.
create or replace function public.is_clinical_staff(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1
      from public.staff_membership sm
     where sm.user_id = auth.uid()
       and sm.organization_id = target_org
       and sm.is_active
       and sm.role in ('pharmacist', 'technician')
  );
$$;

revoke all on function public.is_clinical_staff(uuid) from public;
grant execute on function public.is_clinical_staff(uuid) to authenticated;

-- Clinical staff may read patient profiles in their own organization.
-- Staff reads are audited separately by the server; see audit_event.
create policy patient_profile_select_staff
  on public.patient_profile for select
  using (public.is_clinical_staff(organization_id));

create policy organization_select_member
  on public.organization for select
  using (
    public.is_clinical_staff(id)
    or exists (
      select 1 from public.patient_profile p
       where p.id = (select auth.uid())
         and p.organization_id = organization.id
    )
  );

-- ---------------------------------------------------------------------------
-- Audit: appended by the server only. Nobody reads it through the API, and
-- nobody may rewrite history.
-- ---------------------------------------------------------------------------
create table if not exists public.audit_event (
  id               bigint generated always as identity primary key,
  organization_id  uuid        references public.organization (id),
  actor_user_id    uuid,
  actor_role       text        not null,
  action           text        not null,
  subject_table    text        not null,
  subject_id       text,
  -- Never put patient detail in here; it is a pointer, not a copy.
  detail           jsonb       not null default '{}'::jsonb,
  occurred_at      timestamptz not null default now()
);

create index if not exists audit_event_subject_idx on public.audit_event (subject_table, subject_id, occurred_at desc);

alter table public.audit_event enable row level security;
alter table public.audit_event force row level security;
-- Deliberately no policies: only the service role writes and reads audit rows.

-- ---------------------------------------------------------------------------
-- Profile creation on signup. Runs as definer so a brand new user, who has no
-- insert policy, still gets exactly one profile row with server-set values.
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

  insert into public.patient_profile (id, organization_id, is_guest, phone_e164, email)
  values (
    new.id,
    default_org,
    coalesce(new.is_anonymous, false),
    new.phone,
    new.email
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- updated_at maintenance.
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists patient_profile_touch on public.patient_profile;
create trigger patient_profile_touch
  before update on public.patient_profile
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Table grants. RLS filters rows; grants decide which verbs exist at all.
-- ---------------------------------------------------------------------------
revoke all on public.organization, public.patient_profile, public.staff_membership, public.audit_event
  from anon, authenticated;

grant select on public.organization to authenticated;
grant select on public.patient_profile to authenticated;
-- Column-level grant, not a blanket update: a patient may correct their own
-- details but can never mark a channel verified, change organization, drop
-- their guest flag, or edit a phone number outside the verification flow.
grant update (full_name, date_of_birth, email, preferred_pharmacist_id)
  on public.patient_profile to authenticated;
grant select on public.staff_membership to authenticated;
-- anon (a visitor with no session at all) gets nothing.
