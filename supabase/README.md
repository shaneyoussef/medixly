# `supabase/` — the database

Medixly's database is Postgres on Supabase. Its whole structure (tables,
access rules, functions) is defined by the numbered SQL files in
`migrations/`, applied in order. The files are the source of truth: if it is
not in a migration, it is not part of Medixly.

| Project | Purpose | Region |
|---|---|---|
| `medixly-dev` (`kcqwhswnahdxlijthyhp`) | Test database, synthetic data only. Migrations 0001–0020 applied | `ca-central-1` (Canada) |
| Production | Not created yet | — |

## Principles every migration follows

- **Deny by default.** Every table enables Row Level Security and grants
  nothing until a policy allows it. The browser's publishable key is not
  permission.
- **Functions are the API** for anything that changes state
  (`transition_service_request`, `post_sealed_message`, `submit_site_feedback`,
  the vaccine commands…). They are `security definer`, check the caller
  themselves, and pin `search_path`.
- **Revoke, then grant.** New functions start with `revoke all … from public`
  and grant execute only to the roles that need it.
- **No plaintext clinical content.** Chat, request details and notes are
  stored as sealed envelopes.
- **Organisation-scoped.** Every row belongs to an `organization`.
- **Explain at the top.** Each file opens with a comment saying what it does
  and why.

## Migrations

| File | What it does |
|---|---|
| `0001_identity` | Organisations, patient profiles, staff memberships, audit log |
| `0002_service_requests` | Requests, their append-only history, assignment, the status-change function |
| `0003_tighten_function_grants` | Closes two gaps Supabase's linter found in function permissions |
| `0004_revoke_public_execute` | Removes the default PUBLIC grant on functions |
| `0005_identity_sync_and_audit` | Profile mirrors the sign-in record; the database audits identity changes; blocks silent phone takeover |
| `0006_normalize_phone_at_boundary` | Stores phone numbers in one format (`+1…`) |
| `0007_allow_first_phone_attach` | Lets an account add its first phone number, still blocks changing one |
| `0008_encrypted_chat` | End-to-end encrypted chat: public keys and sealed envelopes only |
| `0009_delivery_details` | Delivery address and contact a patient can keep on their profile |
| `0010_vaccine_book` | First vaccine booking store (superseded by 0015) |
| `0011_sealed_requests` | Patients submit requests with the details sealed |
| `0012_pin_chat_trigger_search_path` | Hardening flagged by the linter |
| `0013_retention` | Scheduled deletion of chat and requests per the pharmacy's policy, with records holds |
| `0014_key_backup` | Encrypted backup of a pharmacist's device key under a recovery code |
| `0015_vaccine_tables` | Vaccine booking in real tables: vaccines, clinic days, pools, vials, bookings, waitlist |
| `0016_vaccine_patient_views` | What a patient may see of booking availability |
| `0017_vaccine_staff` | The pharmacist's vaccine board, short-vial decision, email outbox, calendar feed |
| `0018_video_calls` | Video consultation signalling (connection details only, never media) |
| `0019_sealed_status_notes` | Pharmacist's notes on a request are sealed to the patient |
| `0020_site_feedback` | Anonymous feedback from the website |
| `0021_site_feedback_reply_email` | Optional reply email on website feedback (not yet applied to `medixly-dev`) |

On `medixly-dev` some migrations were applied in smaller parts (for example
`0013b_retention_schedule`, `0015a`–`0015f`, `0017a`/`0017b`) and the last part
of 0019 is recorded as `0019b`/`0019c`. The result matches the files here.

## Making a database change

1. **Write a new file**, `migrations/00NN_short_name.sql`, with the next
   number. Never edit a migration that has already been applied: write a new
   one that changes it.
2. Start it with a comment: what it does, why, and which decision it serves.
3. Add the file to the `MIGRATIONS` list in `tests/db/harness.ts`, and add a
   test in `tests/db/` for any new access rule. `npm test` runs every
   migration against an in-process Postgres.
4. Apply it to `medixly-dev`: paste it into **Supabase → SQL Editor**, or use
   the Supabase CLI (`supabase db push`), or ask Claude to apply it through the
   Supabase connector.
5. Merge the code that depends on it **after** the migration is applied, so
   the deployed app never expects a table that does not exist yet.
