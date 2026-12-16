-- Website feedback may carry a reply address.
--
-- The new website's "We listen" form has an optional "Email, if you'd like a
-- reply" field. A visitor who fills it in is asking to be contacted, so the
-- address is kept with that one note. Notes without it stay anonymous.
-- The form tells visitors to leave out health information.

alter table public.site_feedback
  add column reply_email text
    check (reply_email is null or (char_length(reply_email) <= 254 and reply_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'));

-- Replaces the one-argument version from 0020; the address is optional.
drop function public.submit_site_feedback(text);

create or replace function public.submit_site_feedback(p_message text, p_reply_email text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_message text := btrim(coalesce(p_message, ''));
  v_email text := nullif(btrim(coalesce(p_reply_email, '')), '');
  v_id uuid;
begin
  if char_length(v_message) < 1 or char_length(v_message) > 2000 then
    raise exception 'feedback must be between 1 and 2000 characters' using errcode = '22023';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+$') then
    raise exception 'reply email is not an email address' using errcode = '22023';
  end if;
  insert into public.site_feedback (message, reply_email) values (v_message, v_email) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.submit_site_feedback(text, text) from public;
grant execute on function public.submit_site_feedback(text, text) to anon, authenticated;
