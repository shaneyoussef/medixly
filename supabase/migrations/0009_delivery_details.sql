-- Delivery details a patient can keep on their own profile.
--
-- These are not the verified sign-in number. delivery_phone is the number
-- they want a driver to call, and they can change it without re-proving the
-- account phone. A patient can update only their own row, and only these
-- columns.

alter table public.patient_profile
  add column if not exists delivery_phone text
    check (delivery_phone is null or length(btrim(delivery_phone)) between 1 and 40),
  add column if not exists delivery_address text
    check (delivery_address is null or length(btrim(delivery_address)) between 1 and 300),
  add column if not exists delivery_notes text
    check (delivery_notes is null or length(btrim(delivery_notes)) between 1 and 400);

grant update (delivery_phone, delivery_address, delivery_notes)
  on public.patient_profile to authenticated;
