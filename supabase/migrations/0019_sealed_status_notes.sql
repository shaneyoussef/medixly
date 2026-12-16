-- Medixly — the pharmacist's note on a request is end-to-end encrypted.
--
-- Until now a status note (asking for more information, or saying a request
-- cannot be done) was stored as plain text in request_event, and the patient
-- never saw it. Now the pharmacist's device seals the note and sends it to the
-- patient's chat as an ordinary encrypted message; the history keeps only a
-- pointer to that message. The server never holds the words.

alter table public.request_event add column if not exists note_message_id uuid;

drop function if exists public.transition_service_request(uuid, text, text);

create or replace function public.transition_service_request(
  p_request_id      uuid,
  p_to_status       text,
  p_note_message_id uuid default null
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
  if p_to_status in ('NEEDS_INFO','REJECTED') and p_note_message_id is null then
    raise exception 'a note is required for %', p_to_status using errcode = '22023';
  end if;

  -- The note is a sealed message this person just sent to this patient.
  if p_note_message_id is not null and not exists (
    select 1
      from public.chat_message m
      join public.chat_conversation c on c.id = m.conversation_id
     where m.client_message_id = p_note_message_id
       and m.sender_id = v_actor
       and c.patient_id = v_request.patient_id
       and c.organization_id = v_request.organization_id
       and m.created_at > now() - interval '1 hour'
  ) then
    raise exception 'the note must first be sent to the patient as a secure message' using errcode = '22023';
  end if;

  insert into public.request_event (request_id, from_status, to_status, actor_kind, actor_user_id, note, note_message_id)
  values (p_request_id, v_request.status, p_to_status, v_kind, v_actor, null, p_note_message_id);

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

revoke all on function public.transition_service_request(uuid, text, uuid) from public, anon;
grant execute on function public.transition_service_request(uuid, text, uuid) to authenticated;

-- No new plain-text note can be written, even directly. NOT VALID leaves the
-- few notes written before this change in the history, unchanged.
alter table public.request_event
  add constraint request_event_no_new_plaintext_note check (note is null) not valid;
