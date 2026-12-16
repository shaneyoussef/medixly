-- Vaccine booking book for one pharmacy.
--
-- The patient-facing page does not require a signed-in account: a visitor
-- joins a vial pool or picks a clinic day with their name, email, and phone.
-- Those details therefore have no auth.uid() to own the row. Clients cannot
-- read or write this table. Server actions are the only writer, and clinical
-- staff can read their own pharmacy's book.

create table if not exists public.vaccine_book (
  organization_id uuid primary key references public.organization (id),
  state           jsonb       not null,
  updated_at      timestamptz not null default now()
);

alter table public.vaccine_book enable row level security;
alter table public.vaccine_book force row level security;

create policy vaccine_book_select_staff
  on public.vaccine_book for select
  using (public.is_clinical_staff(organization_id));

grant select on public.vaccine_book to authenticated;
