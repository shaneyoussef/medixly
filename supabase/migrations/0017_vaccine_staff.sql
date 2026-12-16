-- Medixly — vaccine booking, phases 3–5.
--
-- 3. The pharmacist's board: one call returns what the dashboard shows, plus
--    the "short vial" decision (a vial with fewer confirmed than doses: go
--    ahead, or move everyone to the next clinic day with 24 hours to reply).
-- 4. Email nudges: the outbox is sent through Resend from inside the database
--    once the pharmacy stores its key in Vault. The email carries no health
--    details, only "open Medixly".
-- 5. Calendar: a private subscription link (iCalendar) the pharmacy adds to
--    its Google Workspace calendar. Only a hash of the link is stored.

-- ---------------------------------------------------------------------------
-- 3. Board and short-vial decision
-- ---------------------------------------------------------------------------
alter table public.vaccine_vial_group
  add column if not exists decision text check (decision in ('go'));

create or replace function public.vx_staff_org()
returns uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select sm.organization_id
    from public.staff_membership sm
   where sm.user_id = auth.uid() and sm.is_active and sm.role in ('pharmacist', 'technician')
   order by sm.created_at
   limit 1;
$$;

create or replace function public.vaccine_staff_board()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org   uuid := public.vx_staff_org();
  v_today date := public.vx_today();
begin
  if v_org is null then
    raise exception 'Only pharmacy staff can see vaccine bookings.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'today', v_today,
    'now', public.vx_now(),
    'vaccines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', v.code, 'name', v.name, 'model', v.model, 'available', v.available,
               'doses_per_vial', v.doses_per_vial, 'vial_count', v.vial_count, 'used_vials', v.used_vials,
               'total_doses', v.total_doses, 'used_doses', v.used_doses,
               'doses_per_clinic_day', v.doses_per_clinic_day,
               'pool_count', (select count(*) from public.vaccine_pool_entry e
                               where e.vaccine_id = v.id and e.status = 'in-pool'),
               'waitlist_count', (select count(*) from public.vaccine_waitlist w
                                   where w.vaccine_id = v.id and w.status = 'waiting'),
               'pool', coalesce((
                  select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'phone', e.phone,
                                                      'email', e.email, 'joined_at', e.queued_at)
                                   order by e.queued_at, e.id)
                    from public.vaccine_pool_entry e
                   where e.vaccine_id = v.id and e.status = 'in-pool'), '[]'::jsonb)
             ) order by v.sort)
        from public.vaccine v where v.organization_id = v_org), '[]'::jsonb),
    'vials', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'vaccine', v.name, 'vial_number', g.vial_number, 'clinic_date', g.clinic_date,
               'hours', public.vx_hours_label(g.organization_id, g.clinic_date),
               'capacity', g.capacity, 'status', g.status, 'decision', g.decision,
               'confirmed', (select count(*) from public.vaccine_pool_entry e
                              where e.vial_group_id = g.id and e.status = 'confirmed'),
               'pending', (select count(*) from public.vaccine_pool_entry e
                            where e.vial_group_id = g.id and e.status = 'proposed'),
               'people', coalesce((
                  select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'phone', e.phone,
                                                      'status', e.status, 'respond_by', e.respond_by,
                                                      'attendance', e.attendance)
                                   order by e.queued_at, e.id)
                    from public.vaccine_pool_entry e
                   where e.vial_group_id = g.id and e.status in ('proposed', 'confirmed')), '[]'::jsonb)
             ) order by g.clinic_date, g.created_at)
        from public.vaccine_vial_group g
        join public.vaccine v on v.id = g.vaccine_id
       where g.organization_id = v_org
         and (g.status in ('proposed', 'ready') or (g.status = 'completed' and g.clinic_date >= v_today - 1))), '[]'::jsonb),
    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'name', b.name, 'phone', b.phone, 'vaccine', v.name, 'clinic_date', b.clinic_date,
               'confirmation', b.code, 'attendance', b.attendance) order by b.clinic_date, b.created_at)
        from public.vaccine_booking b
        join public.vaccine v on v.id = b.vaccine_id
       where b.organization_id = v_org and b.status = 'confirmed'
         and b.clinic_date between v_today - 1 and v_today + 13), '[]'::jsonb),
    'waitlist', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', w.id, 'vaccine', v.name, 'name', w.name, 'phone', w.phone, 'email', w.email,
               'joined_at', w.created_at, 'notified_at', w.notified_at) order by v.sort, w.created_at)
        from public.vaccine_waitlist w
        join public.vaccine v on v.id = w.vaccine_id
       where w.organization_id = v_org and w.status = 'waiting'), '[]'::jsonb),
    'schedule', coalesce((
      select jsonb_agg(jsonb_build_object(
               'weekday', d.weekday, 'enabled', d.enabled,
               'sessions', coalesce((
                  select jsonb_agg(jsonb_build_object('starts', to_char(s.starts, 'HH24:MI'), 'ends', to_char(s.ends, 'HH24:MI'))
                                   order by s.starts)
                    from public.clinic_session s
                   where s.organization_id = v_org and s.weekday = d.weekday), '[]'::jsonb)
             ) order by d.weekday)
        from public.clinic_weekday d where d.organization_id = v_org), '[]'::jsonb),
    'email', jsonb_build_object(
      'connected', public.vx_email_ready(),
      'waiting', (select count(*) from public.vaccine_notice n where n.organization_id = v_org and n.sent_at is null),
      'last_sent', (select max(n.sent_at) from public.vaccine_notice n where n.organization_id = v_org)
    ),
    'calendar', jsonb_build_object(
      'on', exists (select 1 from public.vaccine_calendar_feed f where f.organization_id = v_org),
      'created_at', (select f.created_at from public.vaccine_calendar_feed f where f.organization_id = v_org),
      'last_fetched', (select f.last_fetched_at from public.vaccine_calendar_feed f where f.organization_id = v_org)
    )
  );
end;
$$;

-- A vial with fewer confirmed than doses, and nobody left to ask:
--   'go'   — open it anyway on its day;
--   'move' — offer everyone on it the next clinic day, 24 hours to reply.
create or replace function public.vaccine_decide_vial(p_group uuid, p_choice text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_group public.vaccine_vial_group;
  v_next  date;
  v_entry record;
begin
  select * into v_group from public.vaccine_vial_group where id = p_group;
  if not found or not public.is_clinical_staff(v_group.organization_id) then
    raise exception 'That vial was not found.' using errcode = 'P0002';
  end if;
  perform 1 from public.vaccine where id = v_group.vaccine_id for update;
  select * into v_group from public.vaccine_vial_group where id = p_group;
  if v_group.status not in ('proposed', 'ready') then
    raise exception 'That clinic day is already finished.' using errcode = '22023';
  end if;

  if p_choice = 'go' then
    update public.vaccine_vial_group set decision = 'go', updated_at = public.vx_now() where id = p_group;
    perform public.vx_audit(v_group.organization_id, 'staff', 'vaccine.vial_go', 'vaccine_vial_group', p_group);
    return jsonb_build_object('status', 'go', 'clinic_date', v_group.clinic_date);
  elsif p_choice = 'move' then
    v_next := public.vx_next_clinic(v_group.organization_id,
                                    public.vx_clinic_close(v_group.organization_id, v_group.clinic_date));
    if v_next is null then
      raise exception 'There is no later clinic day in the next three weeks.' using errcode = '22023';
    end if;
    update public.vaccine_vial_group set clinic_date = v_next, decision = null, updated_at = public.vx_now()
     where id = p_group;
    for v_entry in
      select id from public.vaccine_pool_entry
       where vial_group_id = p_group and status in ('proposed', 'confirmed')
    loop
      perform public.vx_propose(v_entry.id, p_group);
    end loop;
    perform public.vx_group_refresh(p_group);
    perform public.vx_audit(v_group.organization_id, 'staff', 'vaccine.vial_moved', 'vaccine_vial_group', p_group);
    return jsonb_build_object('status', 'moved', 'clinic_date', v_next);
  end if;
  raise exception 'Choose Go ahead or Move.' using errcode = '22023';
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Email nudges through Resend (pg_net + Vault)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    execute 'create extension if not exists pg_net';
  end if;
end;
$$;

alter table public.vaccine_notice add column if not exists send_request bigint;

create or replace function public.vx_secret(p_name text)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_value text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_value using p_name;
  return nullif(btrim(coalesce(v_value, '')), '');
end;
$$;

create or replace function public.vx_email_ready()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select to_regnamespace('net') is not null
     and public.vx_secret('resend_api_key') is not null
     and public.vx_secret('medixly_email_from') is not null;
$$;

create or replace function public.vx_email_subject(p_kind text)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case p_kind
    when 'proposal'      then 'Your vaccine clinic day is ready — please reply within 24 hours'
    when 'confirmed'     then 'Your vaccine appointment is confirmed'
    when 'booked'        then 'Your vaccine appointment is booked'
    when 'joined-pool'   then 'You joined a vaccine pool'
    when 'waitlist'      then 'You are on a vaccine waitlist'
    when 'waitlist-open' then 'A vaccine you were waiting for can be booked now'
    when 'timeout'       then 'Your vaccine offer ran out'
    when 'cancelled'     then 'Your vaccine booking was cancelled'
    else 'An update about your vaccine booking'
  end;
$$;

-- Sends waiting messages. Returns how many were handed to the email service.
-- Without the key (or outside Supabase) it sends nothing and changes nothing.
create or replace function public.vaccine_send_notices()
returns int
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_key    text := public.vx_secret('resend_api_key');
  v_from   text := public.vx_secret('medixly_email_from');
  v_site   text := coalesce(public.vx_secret('medixly_site_url'), 'https://medixly-version-one.netlify.app');
  v_row    record;
  v_id     bigint;
  v_sent   int := 0;
begin
  if to_regnamespace('net') is null or v_key is null or v_from is null then return 0; end if;
  for v_row in
    select n.id, n.kind, n.to_email
      from public.vaccine_notice n
     where n.sent_at is null and n.created_at > now() - interval '2 days'
     order by n.id
     limit 50
     for update skip locked
  loop
    execute 'select net.http_post(url := $1, headers := $2, body := $3)'
       into v_id
      using 'https://api.resend.com/emails',
            jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
            jsonb_build_object(
              'from', v_from,
              'to', jsonb_build_array(v_row.to_email),
              'subject', public.vx_email_subject(v_row.kind),
              'text', 'Hello,' || chr(10) || chr(10)
                      || 'There is an update about your vaccine booking. Open Medixly to see it and reply:'
                      || chr(10) || v_site || '/?service=VACCINE' || chr(10) || chr(10)
                      || 'For your privacy this email has no health details. Please do not reply to it.');
    update public.vaccine_notice set sent_at = now(), send_request = v_id where id = v_row.id;
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Private calendar link
-- ---------------------------------------------------------------------------
create table if not exists public.vaccine_calendar_feed (
  organization_id  uuid primary key references public.organization (id) on delete cascade,
  token_hash       text not null unique,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  last_fetched_at  timestamptz
);
alter table public.vaccine_calendar_feed enable row level security;
alter table public.vaccine_calendar_feed force row level security;
revoke all on public.vaccine_calendar_feed from anon, authenticated;

create or replace function public.vx_token_hash(p_token text)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$ select encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;

-- Makes a new link (the old one stops working) and returns it once.
create or replace function public.vaccine_calendar_link()
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org   uuid := public.vx_staff_org();
  v_token text := public.vx_new_token();
begin
  if v_org is null or not exists (
    select 1 from public.staff_membership
     where user_id = auth.uid() and organization_id = v_org and is_active and role = 'pharmacist'
  ) then
    raise exception 'Only a pharmacist can make the calendar link.' using errcode = '42501';
  end if;
  insert into public.vaccine_calendar_feed (organization_id, token_hash, created_by, created_at)
  values (v_org, public.vx_token_hash(v_token), auth.uid(), now())
  on conflict (organization_id) do update
    set token_hash = excluded.token_hash, created_by = excluded.created_by,
        created_at = excluded.created_at, last_fetched_at = null;
  perform public.vx_audit(v_org, 'staff', 'vaccine.calendar_link_made', 'organization', v_org);
  return v_token;
end;
$$;

create or replace function public.vaccine_calendar_off()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org uuid := public.vx_staff_org();
begin
  if v_org is null or not exists (
    select 1 from public.staff_membership
     where user_id = auth.uid() and organization_id = v_org and is_active and role = 'pharmacist'
  ) then
    raise exception 'Only a pharmacist can turn off the calendar link.' using errcode = '42501';
  end if;
  delete from public.vaccine_calendar_feed where organization_id = v_org;
  perform public.vx_audit(v_org, 'staff', 'vaccine.calendar_link_off', 'organization', v_org);
end;
$$;

-- What the calendar app fetches: each clinic day from a week ago to five
-- weeks ahead, with who is coming. The link itself is the permission.
create or replace function public.vaccine_calendar_events(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org   uuid;
  v_today date := public.vx_today();
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select organization_id into v_org from public.vaccine_calendar_feed where token_hash = public.vx_token_hash(p_token);
  if v_org is null then return null; end if;
  update public.vaccine_calendar_feed set last_fetched_at = now() where organization_id = v_org;
  perform public.vx_audit(v_org, 'system', 'vaccine.calendar_fetched', 'organization', v_org);

  return jsonb_build_object(
    'pharmacy', (select name from public.organization where id = v_org),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', d.clinic_date,
               'opens', public.vx_clinic_open(v_org, d.clinic_date),
               'closes', public.vx_clinic_close(v_org, d.clinic_date),
               'hours', public.vx_hours_label(v_org, d.clinic_date),
               'people', d.people) order by d.clinic_date)
        from (
          select x.clinic_date, jsonb_agg(jsonb_build_object('name', x.name, 'phone', x.phone, 'vaccine', x.vaccine)
                                          order by x.vaccine, x.name) as people
            from (
              select g.clinic_date, e.name, e.phone, v.name as vaccine
                from public.vaccine_pool_entry e
                join public.vaccine_vial_group g on g.id = e.vial_group_id
                join public.vaccine v on v.id = e.vaccine_id
               where e.organization_id = v_org and e.status = 'confirmed' and g.status <> 'cancelled'
              union all
              select b.clinic_date, b.name, b.phone, v.name
                from public.vaccine_booking b
                join public.vaccine v on v.id = b.vaccine_id
               where b.organization_id = v_org and b.status = 'confirmed'
            ) x
           where x.clinic_date between v_today - 7 and v_today + 35
           group by x.clinic_date
        ) d), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.vx_staff_org() from public, anon, authenticated;
revoke all on function public.vx_secret(text) from public, anon, authenticated;
revoke all on function public.vx_email_ready() from public, anon, authenticated;
revoke all on function public.vx_email_subject(text) from public, anon, authenticated;
revoke all on function public.vx_token_hash(text) from public, anon, authenticated;
revoke all on function public.vaccine_send_notices() from public, anon, authenticated;
revoke all on function public.vaccine_staff_board() from public, anon;
revoke all on function public.vaccine_decide_vial(uuid, text) from public, anon;
revoke all on function public.vaccine_calendar_link() from public, anon;
revoke all on function public.vaccine_calendar_off() from public, anon;
revoke all on function public.vaccine_calendar_events(text) from public;
grant execute on function public.vaccine_staff_board() to authenticated;
grant execute on function public.vaccine_decide_vial(uuid, text) to authenticated;
grant execute on function public.vaccine_calendar_link() to authenticated;
grant execute on function public.vaccine_calendar_off() to authenticated;
grant execute on function public.vaccine_calendar_events(text) to anon, authenticated;

-- Send waiting messages every five minutes (sends nothing until the key is in Vault).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('medixly-vaccine-email', '*/5 * * * *', 'select public.vaccine_send_notices()');
  end if;
end;
$$;
