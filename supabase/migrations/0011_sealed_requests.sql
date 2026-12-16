-- Medixly — patients submit service requests, with the details sealed.
--
-- The request row the pharmacy works from (service, status, reference, who
-- holds it) stays readable, because the queue and the lifecycle need it. What
-- the patient actually asked for — medication names, the other pharmacy,
-- a delivery address — is sealed in the patient's browser to the pharmacy's
-- published device key, exactly like a chat message. The database stores the
-- envelope only and has no column the details could be written into.
--
-- Guests may submit: an anonymous Supabase user is a real account with its
-- own profile, and keeps its requests if it later proves a number.

alter table public.service_request
  add column if not exists sealed_details text
    check (sealed_details is null or length(sealed_details) between 40 and 20000),
  add column if not exists sender_public_key text
    check (sender_public_key is null or sender_public_key ~ '^[A-Za-z0-9_-]{40,200}$');

-- ---------------------------------------------------------------------------
-- The key a patient seals a request to: the pharmacy's clinical device key.
-- Same rule as chat — one active pharmacist or technician with a published
-- key, in the caller's own pharmacy.
-- ---------------------------------------------------------------------------
create or replace function public.request_recipient_key()
returns table (user_id uuid, public_key text, display_name text)
language plpgsql
stable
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

  select organization_id into v_org from public.patient_profile where id = v_actor;
  if v_org is null then
    raise exception 'no patient profile' using errcode = 'P0002';
  end if;

  return query
    select sm.user_id, k.public_key, sm.display_name
      from public.staff_membership sm
      join public.device_public_key k on k.user_id = sm.user_id
     where sm.organization_id = v_org
       and sm.is_active
       and sm.role in ('pharmacist', 'technician')
     order by sm.created_at
     limit 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- Submit one request. The patient is auth.uid(), never a parameter; the
-- pharmacy is the patient's own. The envelope must be a v1 ciphertext object
-- addressed to that pharmacy's clinical key, sent from the caller's own
-- published key. A retried submission with the same key returns the original
-- request instead of creating a second one.
-- ---------------------------------------------------------------------------
create or replace function public.submit_service_request(
  p_service_id        text,
  p_idempotency_key   text,
  p_envelope          text,
  p_sender_public_key text
)
returns table (id uuid, reference text)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor     uuid := auth.uid();
  v_org       uuid;
  v_json      jsonb;
  v_to        text;
  v_published text;
  v_request   public.service_request;
  v_reference text;
  v_attempt   int := 0;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- Only the services that have a finished patient card may be submitted.
  if p_service_id is null or p_service_id not in ('REFILL', 'TRANSFER', 'NEW_PRESCRIPTION', 'MINOR_AILMENT') then
    raise exception 'this service cannot be submitted yet' using errcode = '22023';
  end if;

  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{8,80}$' then
    raise exception 'invalid submission key' using errcode = '22023';
  end if;

  select organization_id into v_org from public.patient_profile where public.patient_profile.id = v_actor;
  if v_org is null then
    raise exception 'no patient profile' using errcode = 'P0002';
  end if;

  select public_key into v_published from public.device_public_key where user_id = v_actor;
  if v_published is null or v_published is distinct from p_sender_public_key then
    raise exception 'unknown sender key' using errcode = '22023';
  end if;

  if p_envelope is null or length(p_envelope) < 40 or length(p_envelope) > 20000 then
    raise exception 'invalid envelope' using errcode = '22023';
  end if;

  begin
    v_json := p_envelope::jsonb;
  exception when others then
    raise exception 'invalid envelope' using errcode = '22023';
  end;

  if v_json ? 'plaintext' or v_json ? 'text' or v_json ? 'body' then
    raise exception 'envelope must not carry plaintext' using errcode = '22023';
  end if;

  if (v_json ->> 'v') is distinct from '1'
     or (v_json ->> 'alg') is distinct from 'X25519-HKDF-SHA256-AES-256-GCM'
     or length(coalesce(v_json ->> 'nonce', '')) not between 8 and 64
     or coalesce(v_json ->> 'nonce', '') !~ '^[A-Za-z0-9_-]+$'
     or length(coalesce(v_json ->> 'ct', '')) not between 8 and 16000
     or coalesce(v_json ->> 'ct', '') !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'invalid envelope' using errcode = '22023';
  end if;

  v_to := v_json ->> 'to';
  if v_to is null or not exists (
    select 1
      from public.device_public_key k
      join public.staff_membership sm on sm.user_id = k.user_id
     where sm.organization_id = v_org
       and sm.is_active
       and sm.role in ('pharmacist', 'technician')
       and k.public_key = v_to
  ) then
    raise exception 'unknown recipient' using errcode = '22023';
  end if;

  -- A retry returns the original request, and only if it is the same one.
  select * into v_request
    from public.service_request r
   where r.patient_id = v_actor and r.idempotency_key = p_idempotency_key;
  if found then
    if v_request.service_id = p_service_id and v_request.sealed_details = p_envelope then
      return query select v_request.id, v_request.reference;
      return;
    end if;
    raise exception 'duplicate submission' using errcode = '23505';
  end if;

  -- A short reference staff can read out on the phone: MX- and five letters
  -- or digits, without the ones that are easy to confuse.
  loop
    v_attempt := v_attempt + 1;
    v_reference := 'MX-' || (
      select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
        from generate_series(1, 5)
    );
    exit when not exists (
      select 1 from public.service_request r where r.organization_id = v_org and r.reference = v_reference
    );
    if v_attempt > 20 then
      raise exception 'could not allocate a reference' using errcode = '40001';
    end if;
  end loop;

  insert into public.service_request (
    organization_id, patient_id, service_id, reference, idempotency_key, sealed_details, sender_public_key
  ) values (
    v_org, v_actor, p_service_id, v_reference, p_idempotency_key, p_envelope, p_sender_public_key
  )
  returning * into v_request;

  insert into public.request_event (request_id, from_status, to_status, actor_kind, actor_user_id)
  values (v_request.id, null, 'SUBMITTED', 'patient', v_actor);

  return query select v_request.id, v_request.reference;
end;
$$;

revoke all on function public.request_recipient_key() from public, anon;
revoke all on function public.submit_service_request(text, text, text, text) from public, anon;
grant execute on function public.request_recipient_key() to authenticated;
grant execute on function public.submit_service_request(text, text, text, text) to authenticated;
