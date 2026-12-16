-- Medixly — end-to-end encrypted chat.
--
-- The database stores sealed envelopes and public keys. It has no column for
-- message text. Opening an envelope requires the recipient's private key,
-- which is created in the browser and is never written here.
--
-- Who may exchange envelopes is still enforced here: a patient and the
-- clinical staff of their pharmacy, and nobody else.

create table if not exists public.device_public_key (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  public_key  text        not null check (public_key ~ '^[A-Za-z0-9_-]{40,200}$'),
  created_at  timestamptz not null default now()
);

alter table public.device_public_key enable row level security;
alter table public.device_public_key force row level security;

-- A person may see their own published key. Everyone else's key is handed out
-- by chat_recipient_keys, which checks the caller first.
create policy device_public_key_select_own
  on public.device_public_key for select
  using (user_id = (select auth.uid()));

create table if not exists public.chat_conversation (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid        not null references public.organization (id),
  patient_id       uuid        not null references public.patient_profile (id) on delete cascade,
  created_at       timestamptz not null default now(),
  unique (organization_id, patient_id)
);

create index if not exists chat_conversation_patient_idx
  on public.chat_conversation (patient_id, created_at desc);

alter table public.chat_conversation enable row level security;
alter table public.chat_conversation force row level security;

create policy chat_conversation_select
  on public.chat_conversation for select
  using (
    patient_id = (select auth.uid())
    or public.is_clinical_staff(organization_id)
  );

create table if not exists public.chat_message (
  id                  uuid primary key default gen_random_uuid(),
  conversation_id     uuid        not null references public.chat_conversation (id) on delete cascade,
  sender_id           uuid        not null references auth.users (id),
  sender_public_key   text        not null check (sender_public_key ~ '^[A-Za-z0-9_-]{40,200}$'),
  client_message_id   uuid        not null,
  -- The sealed envelope. There is deliberately no plaintext column.
  envelope            text        not null check (length(envelope) between 40 and 20000),
  author_label        text        check (author_label is null or length(btrim(author_label)) between 1 and 80),
  created_at          timestamptz not null default now(),
  unique (conversation_id, client_message_id)
);

create index if not exists chat_message_conversation_idx
  on public.chat_message (conversation_id, created_at);

alter table public.chat_message enable row level security;
alter table public.chat_message force row level security;

-- Seeing the conversation is what permits seeing its envelopes. The
-- conversation policy is the actual access check.
create policy chat_message_select
  on public.chat_message for select
  using (exists (
    select 1 from public.chat_conversation c
     where c.id = chat_message.conversation_id
  ));

create or replace function public.reject_chat_message_rewrite()
returns trigger
language plpgsql
as $$
begin
  raise exception 'chat_message is append-only';
end;
$$;

drop trigger if exists chat_message_no_update on public.chat_message;
create trigger chat_message_no_update
  before update or delete on public.chat_message
  for each row execute function public.reject_chat_message_rewrite();

-- ---------------------------------------------------------------------------
-- Publish this device's public key. The first key wins. A second device must
-- not overwrite it: messages already sealed to the first key would then be
-- addressed to a key this new device does not hold.
-- ---------------------------------------------------------------------------
create or replace function public.publish_device_public_key(p_public_key text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor    uuid := auth.uid();
  v_existing text;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  if p_public_key is null or p_public_key !~ '^[A-Za-z0-9_-]{40,200}$' then
    raise exception 'invalid public key' using errcode = '22023';
  end if;

  select public_key into v_existing
    from public.device_public_key
   where user_id = v_actor;

  if v_existing is null then
    insert into public.device_public_key (user_id, public_key)
    values (v_actor, p_public_key);
  elsif v_existing is distinct from p_public_key then
    raise exception 'this account already has a chat key on another device' using errcode = '23505';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- One conversation per patient per pharmacy. Patients open their own. Staff
-- may open a patient's, and nobody else's.
-- ---------------------------------------------------------------------------
create or replace function public.ensure_chat_conversation(p_patient_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor   uuid := auth.uid();
  v_patient uuid;
  v_org     uuid;
  v_id      uuid;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  if p_patient_id is null or p_patient_id = v_actor then
    v_patient := v_actor;
    select organization_id into v_org from public.patient_profile where id = v_actor;
  else
    select organization_id into v_org from public.patient_profile where id = p_patient_id;
    if v_org is null or not public.is_clinical_staff(v_org) then
      raise exception 'conversation not found' using errcode = 'P0002';
    end if;
    v_patient := p_patient_id;
  end if;

  if v_org is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into public.chat_conversation (organization_id, patient_id)
  values (v_org, v_patient)
  on conflict (organization_id, patient_id) do nothing;

  select id into v_id
    from public.chat_conversation
   where organization_id = v_org and patient_id = v_patient;

  return v_id;
end;
$$;

-- The other party's public key, and only if the caller is in the conversation.
-- Empty when the pharmacy has not published a key yet — the client must not
-- send in that case.
create or replace function public.chat_recipient_keys(p_conversation_id uuid)
returns table (user_id uuid, public_key text, display_name text)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor uuid := auth.uid();
  v_conv  public.chat_conversation;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select * into v_conv from public.chat_conversation where id = p_conversation_id;
  if not found then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;

  if v_conv.patient_id = v_actor then
    return query
      select sm.user_id, k.public_key, sm.display_name
        from public.staff_membership sm
        join public.device_public_key k on k.user_id = sm.user_id
       where sm.organization_id = v_conv.organization_id
         and sm.is_active
         and sm.role in ('pharmacist', 'technician')
       order by sm.created_at
       limit 1;
    return;
  end if;

  if public.is_clinical_staff(v_conv.organization_id) then
    return query
      select p.id, k.public_key, coalesce(nullif(btrim(p.full_name), ''), 'Patient')
        from public.patient_profile p
        join public.device_public_key k on k.user_id = p.id
       where p.id = v_conv.patient_id;
    return;
  end if;

  raise exception 'conversation not found' using errcode = 'P0002';
end;
$$;

-- ---------------------------------------------------------------------------
-- Store one sealed envelope. The sender is auth.uid(), never a parameter.
-- The envelope must be the v1 ciphertext object and must not carry a
-- plaintext field. A retried post of the same client id returns the original
-- row when the envelope matches, and refuses it when it does not.
-- ---------------------------------------------------------------------------
create or replace function public.post_sealed_message(
  p_conversation_id   uuid,
  p_client_message_id uuid,
  p_envelope          text,
  p_sender_public_key text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor     uuid := auth.uid();
  v_conv      public.chat_conversation;
  v_json      jsonb;
  v_to        text;
  v_published text;
  v_existing  uuid;
  v_label     text;
begin
  if v_actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select * into v_conv from public.chat_conversation where id = p_conversation_id;
  if not found then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;

  if v_conv.patient_id is distinct from v_actor
     and not public.is_clinical_staff(v_conv.organization_id) then
    raise exception 'conversation not found' using errcode = 'P0002';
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

  -- Postgres interval bounds cannot exceed 255, so length is checked apart
  -- from the character class.
  if (v_json ->> 'v') is distinct from '1'
     or (v_json ->> 'alg') is distinct from 'X25519-HKDF-SHA256-AES-256-GCM'
     or length(coalesce(v_json ->> 'nonce', '')) not between 8 and 64
     or coalesce(v_json ->> 'nonce', '') !~ '^[A-Za-z0-9_-]+$'
     or length(coalesce(v_json ->> 'ct', '')) not between 8 and 16000
     or coalesce(v_json ->> 'ct', '') !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'invalid envelope' using errcode = '22023';
  end if;

  v_to := v_json ->> 'to';
  if v_to is null or v_to !~ '^[A-Za-z0-9_-]{40,200}$' then
    raise exception 'invalid envelope' using errcode = '22023';
  end if;

  if v_conv.patient_id = v_actor then
    if not exists (
      select 1
        from public.device_public_key k
        join public.staff_membership sm on sm.user_id = k.user_id
       where sm.organization_id = v_conv.organization_id
         and sm.is_active
         and sm.role in ('pharmacist', 'technician')
         and k.public_key = v_to
    ) then
      raise exception 'unknown recipient' using errcode = '22023';
    end if;
    v_label := null;
  else
    if not exists (
      select 1 from public.device_public_key k
       where k.user_id = v_conv.patient_id and k.public_key = v_to
    ) then
      raise exception 'unknown recipient' using errcode = '22023';
    end if;
    select sm.display_name into v_label
      from public.staff_membership sm
     where sm.user_id = v_actor
       and sm.organization_id = v_conv.organization_id
       and sm.is_active
     limit 1;
  end if;

  select id into v_existing
    from public.chat_message
   where conversation_id = p_conversation_id
     and client_message_id = p_client_message_id;

  if v_existing is not null then
    if exists (
      select 1 from public.chat_message
       where id = v_existing and envelope = p_envelope
    ) then
      return v_existing;
    end if;
    raise exception 'duplicate message' using errcode = '23505';
  end if;

  insert into public.chat_message (
    conversation_id, sender_id, sender_public_key, client_message_id, envelope, author_label
  ) values (
    p_conversation_id, v_actor, p_sender_public_key, p_client_message_id, p_envelope, v_label
  )
  returning id into v_existing;

  return v_existing;
end;
$$;

revoke all on function public.publish_device_public_key(text) from public, anon, authenticated;
revoke all on function public.ensure_chat_conversation(uuid) from public, anon, authenticated;
revoke all on function public.chat_recipient_keys(uuid) from public, anon, authenticated;
revoke all on function public.post_sealed_message(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.reject_chat_message_rewrite() from public, anon, authenticated;

grant execute on function public.publish_device_public_key(text) to authenticated;
grant execute on function public.ensure_chat_conversation(uuid) to authenticated;
grant execute on function public.chat_recipient_keys(uuid) to authenticated;
grant execute on function public.post_sealed_message(uuid, uuid, text, text) to authenticated;

revoke all on public.device_public_key, public.chat_conversation, public.chat_message
  from anon, authenticated;

grant select on public.device_public_key, public.chat_conversation, public.chat_message
  to authenticated;
