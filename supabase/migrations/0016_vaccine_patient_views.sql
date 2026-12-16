-- Medixly — what a patient sees of vaccine booking in the chat (phase 2).
--
-- A patient's session can read only their own vaccine rows, but choosing a
-- vaccine needs a little about everyone else: how full a pool is and which
-- days still have doses. These two functions return exactly that and no one
-- else's details.

-- "11:00 AM – 1:00 PM, 3:00 PM – 6:00 PM"
create or replace function public.vx_hours_label(p_org uuid, p_date date)
returns text
language sql
stable
set search_path = public, pg_catalog
as $$
  select string_agg(
           to_char(date '2000-01-01' + s.starts, 'FMHH12:MI AM') || ' – ' || to_char(date '2000-01-01' + s.ends, 'FMHH12:MI AM'),
           ', ' order by s.starts)
    from public.clinic_session s
    join public.clinic_weekday w on w.organization_id = s.organization_id and w.weekday = s.weekday
   where s.organization_id = p_org and w.enabled and s.weekday = extract(isodow from p_date)::int;
$$;

-- The pharmacy's vaccines as a patient chooses between them.
create or replace function public.vaccine_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', v.code,
           'name', v.name,
           'model', v.model,
           'group', v.grp,
           'doses_per_vial', v.doses_per_vial,
           'requires_senior', v.requires_senior,
           'pool_count', (select count(*) from public.vaccine_pool_entry e
                           where e.vaccine_id = v.id and e.status = 'in-pool'),
           'waitlist', public.vx_needs_waitlist(v),
           'days', case when v.model = 'direct' then (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'date', d::date,
                      'open', public.vx_day_open_doses(v, d::date),
                      'hours', public.vx_hours_label(v.organization_id, d::date)) order by d), '[]'::jsonb)
               from generate_series(public.vx_today(), public.vx_today() + 13, interval '1 day') d
              where public.vx_day_open_doses(v, d::date) > 0
           ) else '[]'::jsonb end
         ) order by v.sort), '[]'::jsonb)
    from public.vaccine v
   where v.organization_id = public.vx_patient_org()
     and auth.uid() is not null;
$$;

-- The caller's own current vaccine bookings, with their place in line.
create or replace function public.vaccine_my_bookings()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'pool', coalesce((
      select jsonb_agg(jsonb_build_object(
               'token', e.token,
               'status', e.status,
               'name', e.name,
               'vaccine', v.name,
               'code', v.code,
               'capacity', v.doses_per_vial,
               'position', case when e.status = 'in-pool' then (
                  select count(*) from public.vaccine_pool_entry o
                   where o.vaccine_id = e.vaccine_id and o.status = 'in-pool'
                     and (o.queued_at, o.id) <= (e.queued_at, e.id)) end,
               'pool_count', (select count(*) from public.vaccine_pool_entry o
                               where o.vaccine_id = e.vaccine_id and o.status = 'in-pool'),
               'clinic_date', g.clinic_date,
               'hours', case when g.id is not null then public.vx_hours_label(g.organization_id, g.clinic_date) end,
               'respond_by', e.respond_by,
               'joined_at', e.created_at) order by e.created_at)
        from public.vaccine_pool_entry e
        join public.vaccine v on v.id = e.vaccine_id
        left join public.vaccine_vial_group g on g.id = e.vial_group_id
       where e.patient_id = auth.uid()
         and (e.status in ('in-pool', 'proposed')
              or (e.status = 'confirmed' and g.clinic_date >= public.vx_today()))
    ), '[]'::jsonb),
    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'token', b.token,
               'name', b.name,
               'vaccine', v.name,
               'code', v.code,
               'confirmation', b.code,
               'clinic_date', b.clinic_date,
               'hours', public.vx_hours_label(b.organization_id, b.clinic_date)) order by b.clinic_date)
        from public.vaccine_booking b
        join public.vaccine v on v.id = b.vaccine_id
       where b.patient_id = auth.uid() and b.status = 'confirmed' and b.clinic_date >= public.vx_today()
    ), '[]'::jsonb),
    'waitlist', coalesce((
      select jsonb_agg(jsonb_build_object('token', w.token, 'name', w.name, 'vaccine', v.name, 'code', v.code) order by w.created_at)
        from public.vaccine_waitlist w
        join public.vaccine v on v.id = w.vaccine_id
       where w.patient_id = auth.uid() and w.status = 'waiting'
    ), '[]'::jsonb)
  )
  where auth.uid() is not null;
$$;

revoke all on function public.vx_hours_label(uuid, date) from public, anon, authenticated;
revoke all on function public.vaccine_catalog() from public, anon;
revoke all on function public.vaccine_my_bookings() from public, anon;
grant execute on function public.vaccine_catalog() to authenticated;
grant execute on function public.vaccine_my_bookings() to authenticated;
