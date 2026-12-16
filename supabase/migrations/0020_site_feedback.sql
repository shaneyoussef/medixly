-- Website feedback ("We don't post fake reviews. We listen.").
--
-- Anyone visiting the home page may leave a short note. Notes are anonymous:
-- no name, contact or account is stored with them, so this table holds no
-- patient information. Visitors can only add a note through
-- submit_site_feedback(); nobody but active clinical staff can read them.

create table public.site_feedback (
  id         uuid primary key default gen_random_uuid(),
  message    text not null check (char_length(btrim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.site_feedback enable row level security;

revoke all on table public.site_feedback from public, anon, authenticated;
grant select on table public.site_feedback to authenticated;

-- Staff of any organization may read feedback left on the website.
create policy site_feedback_staff_read on public.site_feedback
  for select to authenticated
  using (exists (select 1 from public.organization o where public.is_clinical_staff(o.id)));

-- The only way in. security definer so visitors need no table rights at all;
-- search_path pinned so it cannot be redirected.
create or replace function public.submit_site_feedback(p_message text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_message text := btrim(coalesce(p_message, ''));
  v_id uuid;
begin
  if char_length(v_message) < 1 or char_length(v_message) > 2000 then
    raise exception 'feedback must be between 1 and 2000 characters' using errcode = '22023';
  end if;
  insert into public.site_feedback (message) values (v_message) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.submit_site_feedback(text) from public;
grant execute on function public.submit_site_feedback(text) to anon, authenticated;
