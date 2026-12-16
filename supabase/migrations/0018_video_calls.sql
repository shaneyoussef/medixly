-- Medixly — video consultations.
--
-- One patient, one pharmacist, a direct encrypted WebRTC call between their
-- devices. The server only carries the two connection descriptions (offer
-- and answer) while the call is being set up, and clears them when it ends.
-- Nothing is recorded; what was said is never stored. The row keeps only
-- who, when and how long, for the pharmacy's records.

create table if not exists public.video_call (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organization (id) on delete cascade,
  patient_id       uuid references public.patient_profile (id) on delete set null,
  preference       text not null check (preference in ('now', 'today', 'time')),
  preferred_time   text check (preferred_time is null or length(preferred_time) between 1 and 60),
  status           text not null default 'requested'
                   check (status in ('requested', 'ringing', 'live', 'ended', 'cancelled', 'missed', 'expired')),
  pharmacist_id    uuid references auth.users (id) on delete set null,
  pharmacist_name  text,
  offer            text check (offer is null or length(offer) <= 20000),
  answer           text check (answer is null or length(answer) <= 20000),
  requested_at     timestamptz not null default now(),
  ringing_at       timestamptz,
  answered_at      timestamptz,
  ended_at         timestamptz,
  ended_by         text check (ended_by in ('patient', 'pharmacist', 'system')),
  updated_at       timestamptz not null default now()
);

create index if not exists video_call_patient_idx on public.video_call (patient_id, requested_at desc);
create index if not exists video_call_org_idx on public.video_call (organization_id, status, requested_at);
-- One open request per patient.
create unique index if not exists video_call_one_open_idx on public.video_call (patient_id)
  where status in ('requested', 'ringing', 'live', 'missed');

alter table public.video_call enable row level security;
alter table public.video_call force row level security;

create policy video_call_select on public.video_call for select
  using (patient_id = (select auth.uid()) or public.is_clinical_staff(organization_id));

revoke all on public.video_call from anon;
grant select on public.video_call to authenticated;

create or replace function public.vc_audit(p_org uuid, p_role text, p_action text, p_call uuid)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  insert into public.audit_event (organization_id, actor_user_id, actor_role, action, subject_table, subject_id)
  values (p_org, auth.uid(), p_role, p_action, 'video_call', p_call::text);
$$;

-- Patient: ask for a call.
create or replace function public.video_request(p_preference text, p_time text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_org  uuid;
  v_id   uuid;
  v_time text := nullif(btrim(coalesce(p_time, '')), '');
begin
  select organization_id into v_org from public.patient_profile where id = auth.uid();
  if v_org is null then
    raise exception 'Open Medixly again to ask for a video call.' using errcode = '42501';
  end if;
  if p_preference not in ('now', 'today', 'time') then
    raise exception 'Choose when you would like the call.' using errcode = '22023';
  end if;
  if p_preference = 'time' and (v_time is null or length(v_time) > 60) then
    raise exception 'Write the time that suits you, like "after 3 PM".' using errcode = '22023';
  end if;
  if exists (select 1 from public.video_call where patient_id = auth.uid()
              and status in ('requested', 'ringing', 'live', 'missed')) then
    raise exception 'You already asked for a video call. Your pharmacist will call you here.' using errcode = '23505';
  end if;
  insert into public.video_call (organization_id, patient_id, preference, preferred_time)
  values (v_org, auth.uid(), p_preference, case when p_preference = 'time' then v_time end)
  returning id into v_id;
  perform public.vc_audit(v_org, 'patient', 'video.requested', v_id);
  return v_id;
end;
$$;

-- Pharmacist: ring the patient with this device's connection offer.
create or replace function public.video_ring(p_call uuid, p_offer text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_call public.video_call;
  v_name text;
begin
  select * into v_call from public.video_call where id = p_call for update;
  if not found or not public.is_clinical_staff(v_call.organization_id) then
    raise exception 'That call request was not found.' using errcode = 'P0002';
  end if;
  if v_call.status not in ('requested', 'missed') then
    raise exception 'This call is no longer waiting.' using errcode = '22023';
  end if;
  if p_offer is null or length(p_offer) not between 20 and 20000 then
    raise exception 'The call could not start. Please try again.' using errcode = '22023';
  end if;
  select coalesce(display_name, 'Your pharmacist') into v_name
    from public.staff_membership
   where user_id = auth.uid() and organization_id = v_call.organization_id and is_active limit 1;
  update public.video_call
     set status = 'ringing', offer = p_offer, answer = null, pharmacist_id = auth.uid(),
         pharmacist_name = v_name, ringing_at = now(), updated_at = now()
   where id = p_call;
  perform public.vc_audit(v_call.organization_id, 'staff', 'video.ringing', p_call);
end;
$$;

-- Patient: pick up with this device's answer.
create or replace function public.video_answer(p_call uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_call public.video_call;
begin
  select * into v_call from public.video_call where id = p_call for update;
  if not found or v_call.patient_id is distinct from auth.uid() then
    raise exception 'That call was not found.' using errcode = 'P0002';
  end if;
  if v_call.status <> 'ringing' then
    raise exception 'The pharmacist is no longer calling.' using errcode = '22023';
  end if;
  if p_answer is null or length(p_answer) not between 20 and 20000 then
    raise exception 'The call could not connect. Please try again.' using errcode = '22023';
  end if;
  update public.video_call set status = 'live', answer = p_answer, answered_at = now(), updated_at = now()
   where id = p_call;
  perform public.vc_audit(v_call.organization_id, 'patient', 'video.answered', p_call);
end;
$$;

-- Either side: hang up. A patient can also withdraw a request; "Not now"
-- while ringing leaves the request open for a later call.
create or replace function public.video_end(p_call uuid, p_reason text default 'hangup')
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_call   public.video_call;
  v_role   text;
  v_status text;
begin
  select * into v_call from public.video_call where id = p_call for update;
  if not found then raise exception 'That call was not found.' using errcode = 'P0002'; end if;
  if v_call.patient_id = auth.uid() then
    v_role := 'patient';
  elsif public.is_clinical_staff(v_call.organization_id) then
    v_role := 'pharmacist';
  else
    raise exception 'That call was not found.' using errcode = 'P0002';
  end if;

  v_status := case
    when v_call.status = 'live' then 'ended'
    when v_call.status = 'ringing' and v_role = 'patient' and p_reason = 'not-now' then 'missed'
    when v_call.status = 'ringing' and v_role = 'pharmacist' then 'missed'
    when v_call.status in ('requested', 'ringing', 'missed') and v_role = 'patient' then 'cancelled'
    when v_call.status in ('requested', 'missed') and v_role = 'pharmacist' and p_reason = 'close' then 'cancelled'
    else v_call.status
  end;
  if v_status = v_call.status then return v_status; end if;

  update public.video_call
     set status = v_status, offer = null, answer = null,
         ended_at = case when v_status in ('ended', 'cancelled') then now() else ended_at end,
         ended_by = case when v_status in ('ended', 'cancelled') then v_role else ended_by end,
         updated_at = now()
   where id = p_call;
  perform public.vc_audit(v_call.organization_id, case when v_role = 'patient' then 'patient' else 'staff' end,
                          'video.' || v_status, p_call);
  return v_status;
end;
$$;

-- The clock: unanswered rings, forgotten calls, stale requests.
create or replace function public.video_tick()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_missed  int;
  v_ended   int;
  v_expired int;
begin
  update public.video_call set status = 'missed', offer = null, answer = null, updated_at = now()
   where status = 'ringing' and ringing_at < now() - interval '90 seconds';
  get diagnostics v_missed = row_count;
  update public.video_call
     set status = 'ended', offer = null, answer = null, ended_at = now(), ended_by = 'system', updated_at = now()
   where status = 'live' and answered_at < now() - interval '3 hours';
  get diagnostics v_ended = row_count;
  update public.video_call
     set status = 'expired', offer = null, answer = null, ended_at = now(), ended_by = 'system', updated_at = now()
   where status in ('requested', 'missed') and requested_at < now() - interval '24 hours';
  get diagnostics v_expired = row_count;
  return jsonb_build_object('missed', v_missed, 'ended', v_ended, 'expired', v_expired);
end;
$$;

revoke all on function public.vc_audit(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.video_tick() from public, anon, authenticated;
revoke all on function public.video_request(text, text) from public, anon;
revoke all on function public.video_ring(uuid, text) from public, anon;
revoke all on function public.video_answer(uuid, text) from public, anon;
revoke all on function public.video_end(uuid, text) from public, anon;
grant execute on function public.video_request(text, text) to authenticated;
grant execute on function public.video_ring(uuid, text) to authenticated;
grant execute on function public.video_answer(uuid, text) to authenticated;
grant execute on function public.video_end(uuid, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('medixly-video-tick', '* * * * *', 'select public.video_tick()');
  end if;
end;
$$;

-- Retention: video call records follow the closed-request period.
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
  v_video    int;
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

    -- Video call records (who, when, how long): same period as closed requests.
    delete from public.video_call v
     where v.organization_id = v_org.id
       and v.status in ('ended', 'cancelled', 'missed', 'expired')
       and v.updated_at < now() - make_interval(days => v_org.closed_request_days)
       and not exists (select 1 from public.records_hold h where h.patient_id = v.patient_id and h.released_at is null);
    get diagnostics v_video = row_count;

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
       and not exists (select 1 from public.video_call v where v.patient_id = p.id)
       and not exists (select 1 from public.records_hold h where h.patient_id = p.id)
       and not exists (select 1 from public.staff_membership sm where sm.user_id = p.id);
    get diagnostics v_guests = row_count;

    insert into public.audit_event (organization_id, actor_role, action, subject_table, detail)
    values (v_org.id, 'system', 'retention.purged', 'organization',
            jsonb_build_object('chat_messages', v_messages, 'closed_requests', v_requests,
                               'empty_guests', v_guests, 'vaccine_records', v_vaccine,
                               'video_calls', v_video));

    v_total := v_total || jsonb_build_object(
      'organization_id', v_org.id, 'chat_messages', v_messages,
      'closed_requests', v_requests, 'empty_guests', v_guests, 'vaccine_records', v_vaccine,
      'video_calls', v_video);
  end loop;

  perform set_config('medixly.retention_purge', 'off', true);
  return v_total;
end;
$$;
