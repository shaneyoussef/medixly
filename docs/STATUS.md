# Status

_Last updated: 2026-12-25._

This page answers "where is the build right now?". The current snapshot comes
first; the full history of how it got here follows under
[History](#history), newest first.

## Current snapshot

| Area | State |
|---|---|
| Website | Live at `/`. "Just message your pharmacist.": a message box and service bubbles that start in the app, "Why Medixly", feedback form |
| Patient app | Live at `/chat`. Refill, upload, transfer, vaccine, minor ailment, video and OTC services built; four services are labelled placeholders |
| Pharmacist dashboard | Live at `/staff`. Queue, request details, status changes, encrypted messages, vaccine board, video, settings. Second factor required |
| Design | One design system taken from the new website, shared with the app and dashboard. See [`DESIGN.md`](DESIGN.md) |
| Database | `medixly-dev` (test, synthetic data only), migrations 0001–0020 applied |
| Deployment | Netlify, from `main`: <https://medixly-version-one.netlify.app> |
| Cloudflare test site | `medixly-test`, built from GitHub by Cloudflare, using `medixly-dev`. See the README's "Deploying" section |
| Production | Not set up. No real patient data may be used yet |

### Recently shipped

| Date | Change | Pull request |
|---|---|---|
| 2026-12-25 | App and dashboard restyled with the new website's design system | [#3](https://github.com/shaneyoussef/medixly/pull/3) |
| 2026-11-04 | App and dashboard restyled in the website's Collage look | [#38](https://github.com/shaneyoussef/Medixly-version-one/pull/38) |
| 2026-11-04 | Website, app and dashboard joined at one address; feedback table applied to `medixly-dev` | [#39](https://github.com/shaneyoussef/Medixly-version-one/pull/39) |
| 2026-11-04 | Repository documentation reorganised | this change |

### Next actions

1. Confirm the latest deploy is live (the site should show the website at `/`
   and the app at `/chat`).
2. Create the owner's pharmacist account on `medixly-dev` and test a request
   end to end: patient sends from `/chat`, pharmacist answers from `/staff`.
3. Choose an SMS provider so phone sign-in codes can be sent.
4. Before real patients: a production Supabase project and the items under
   "Still to do" in [`ARCHITECTURE.md`](ARCHITECTURE.md#security-model).

---

## History

_The entries below were written as the build progressed. They are kept as a
record and are not updated; where they disagree with the snapshot above, the
snapshot is current._

### Active position

| Field | Value |
|---|---|
| Active build section | **C — request foundation** and **O — staff dashboard**, brought forward at the owner's request |
| Active function | Sign in, sign up, guest session — code complete, **not yet connected to a live Supabase project** |
| Next exact action | Owner switches on the phone provider and an SMS service in the Supabase dashboard; then build Refill so the dashboard has real requests |
| Branch | `claude/auth-compliance-hardening` (auth hardening pass on top of `claude/medixly-baseline-klyvd9`) |

Sections A and B are complete. Section C is in progress.

### What exists now

#### Completed — build sections A and B

See the previous entries: repository baseline, and the chat shell (header,
timeline, composer, service menu, blue chip, coachmark, service card frame,
pharmacist selector, PWA install, offline and empty states).

#### Completed this pass — build section C, sign in and sign up

| Piece | State |
|---|---|
| Identity schema and Row Level Security migration | **Applied to `medixly-dev`** and verified live |
| Sign in / sign up — one mobile number, one texted code, no password | Built |
| Continue as a guest | Built — a guest is a real anonymous Supabase user, not an unauthenticated side door |
| Google and Apple sign-in | Built, including the OAuth callback route |
| Sign out | Built |
| Session refresh on every request (`src/proxy.ts`) | Built |
| Server-side session reader (`getViewer`) | Built — verifies the token with Supabase rather than trusting a cookie |
| "Not connected yet" behaviour | Built — every path says so plainly instead of faking a sign-in |
| Menu and account screen reflect who is signed in | Built |
| Guest keeps their requests when they add their number | Built (owner decision, 2026-09-12) |

**There are no passwords in Medixly.** The owner asked for one-step sign-in, so
a patient types their mobile number, receives a six-digit code, and is in. The
same screen serves a new patient and a returning one — there is no separate
sign-up, and no password to reset, forget, reuse or leak. Mobile numbers are
normalised to E.164, so `613 555 0100` and `+1 613 555 0100` are one account.

This makes the SMS provider load-bearing: without it, only Google, Apple and
guest access can work at all. Every path says so rather than pretending.

**A guest who adds their number keeps everything they already sent.** This is
not a merge: the guest's own anonymous user becomes the permanent account, so
the owner of every existing row never changes. The only link is a number the
person proves they hold by entering a texted code — never a name, a date of
birth or a device. If the number already belongs to an account, it stops and
offers sign-in to that account instead.

#### Completed this pass — the pharmacist dashboard

| Piece | State |
|---|---|
| Request lifecycle, defined once for every service | Built and tested |
| `service_request`, `request_event`, `staff_assignment` tables with RLS | **Applied to `medixly-dev`** and verified live |
| Overview: late, unassigned, mine, waiting on patient, and what to do first | Built |
| Request queue with filters and per-filter counts | Built |
| Request detail: history, patient panel, and only the legal next steps | Built |
| Staff access control, with configuration admins kept out of records | Built |
| Patients, Orders | Honest placeholders |
| Adapts to a single pharmacist | Built — assignment controls appear only with a team |
| Two-step login for staff, required before the dashboard opens | Built |

Two properties matter more than the screens:

- **The buttons come from the same table the database enforces.** A test reads
  both the TypeScript lifecycle and the SQL function and fails if they
  disagree, so a pharmacist can never be shown a change the server will refuse.
- **History is append-only.** A database trigger rejects any update or delete
  on `request_event`, including from the pharmacy. A correction is a new entry.

**Only one pharmacist has dashboard access** (owner's decision). The dashboard
counts active clinical staff and adapts: with one person there is no
"Unassigned", no "Mine" and no assignment panel, because every request is
already yours. It shows the shape of the work instead — New, In progress,
Waiting on patient, Late. The database still models a team, so those controls
return by themselves the day a second pharmacist joins. On the patient side,
the chat names the pharmacist rather than offering a choice with one answer.

The dashboard currently runs on clearly labelled synthetic requests, because
no patient service has been built to create real ones. A standing banner says so, and every action refuses with
"nothing was changed" rather than pretending.

#### What the migration actually enforces

`supabase/migrations/0001_identity.sql` creates `organization`,
`patient_profile`, `staff_membership` and `audit_event`. Every table has Row
Level Security enabled **and forced**, denies by default, and opens only
through named policies:

- A patient reads and corrects only their own profile.
- A patient cannot mark their own number verified, move themselves to another
  pharmacy, stop being a guest, insert a profile, or delete one. This is a
  column-level grant, not a policy that could be argued around.
- Clinical staff read patients in their own pharmacy only, and only while the
  membership is active.
- A configuration admin has no clinical read access at all.
- `audit_event` has no policies whatsoever: only the server's own key touches it.
- New auth users get exactly one profile, created by a trigger, with anonymous
  users flagged as guests.
- A patient sees only their own requests; staff see only their own pharmacy's.
- Nobody can write a request status directly — not even a pharmacist. Every
  change goes through a database function that checks who is asking and whether
  the transition is legal, and writes the history entry in the same
  transaction.
- Starting work assigns the request to you, but never takes it from a colleague
  who already holds it.
- A request cannot be assigned to somebody who does not actively work there.
- A retried submission carries the same idempotency key and cannot create a
  second request.

### Tests and outcomes

Re-run on the owner's machine on 2026-09-13 after the auth hardening pass.

| Check | Command | Result |
|---|---|---|
| Type checking | `npm run typecheck` | **Pass** |
| Lint | `npm run lint` | **Pass** |
| Unit, component and database tests | `npm test` | **Pass** — 131 tests, 12 files |
| Browser end-to-end (mobile for patients, desktop for staff) | `npm run test:e2e` | **Pass** — 29 tests |
| Production build | `npm run build` | **Pass** — 20 routes plus the session proxy |

#### Database and Row Level Security tests are real

`tests/db/rls.test.ts` runs the actual migration file against an in-process
PostgreSQL 18 (PGlite) with a shim that supplies only what Supabase itself
supplies — the `auth` schema, `auth.uid()`, and the anon / authenticated /
service_role roles. Nothing about the policies is mocked. 18 tests cover:

- one profile per new user, guests flagged correctly
- patient A cannot read, update, insert or delete patient B's profile
- a patient cannot self-verify, change pharmacy, or clear their guest flag
- a visitor with no session sees nothing
- a pharmacist reads their own pharmacy's patients, not another pharmacy's
- a configuration admin reads no clinical records
- deactivating a staff membership removes access immediately
- the audit table is unreadable and unwritable through the API roles

#### Dashboard and lifecycle tests

26 lifecycle tests, including the check that the screen's buttons and the
database's rules are the same set. 17 database tests covering: a patient sees
only their own requests; an outsider sees none; a direct status write is
refused even for a pharmacist; illegal jumps (new straight to completed) are
rejected; a reason is required before telling a patient anything; a patient may
cancel before work starts but not after; one patient cannot touch another's
request; another pharmacy's request reads as missing; history records every
step and cannot be edited or deleted; assignment refuses non-staff; and a
retried submission stays one request.

9 dashboard browser tests on a desktop viewport: the overview leads with what
needs attention and flags what is late; filters work and count correctly; a
request shows its history and only its legal next steps; a finished request
offers no way to reopen it; a note is demanded before the patient is told
something; the demo refuses every change and says so; unbuilt screens say they
are unbuilt; and the whole dashboard still works at phone width.

#### Auth behaviour tests

14 validation tests (phone normalisation, code format, number masking,
open-redirect safety) and 15 browser tests covering: the sign-in screen holds
exactly one field and no password input anywhere; the same screen serves new
and returning patients, so it cannot reveal who is already a patient; a bad
number is caught before anything is sent; a valid number with no account
service reports "not connected" and does not redirect; Google, Apple and guest
never fake success; the code screen bounces anyone with no code in flight; the
old sign-up address is gone; and the guest-upgrade screens are unreachable
without a session.

#### Not tested, and why

- **No dashboard action has been performed against a real database.** The
  lifecycle is tested against a real PostgreSQL, but the path from a button to
  that function has only been exercised in demo mode, where it refuses.
- **Audited staff reads are still not written.** Auth events and identity
  changes are now recorded (see the hardening pass above), but opening a
  patient record is not yet — that writer lands with the first real
  record-viewing path.
- **The new audit writes have not been observed against a live project.**
  They are no-ops without `SUPABASE_SECRET_KEY`, and this machine's runs used
  no key. Verify one row lands in `audit_event` after the first real sign-in.
- **The guest upgrade has not been exercised against a real project.** The
  "number already registered" branch in particular is reasoned from Supabase's
  documented behaviour, not observed. It must be verified once a development
  project is connected.
- **No sign-up against a real Supabase project has been performed.** This
  container's network policy blocks `*.supabase.co` entirely (confirmed: the
  egress proxy answers 403 to every connection). The Supabase management API
  reaches the project, but every database and auth call times out.
- Screen reader and real-device checks: not run. Labels, focus order, focus
  trapping and error announcement are implemented and reviewed by inspection.

### The development database is live

A dedicated free Supabase project, **`medixly-dev`** (ref
`kcqwhswnahdxlijthyhp`, `ca-central-1`), was created for this repository so the
owner's existing project stays untouched. All four migrations are applied.

Verified directly against it on 2026-09-12: one organisation row, 10 policies,
7 tables with row level security enabled **and** forced, and the `anon` role
refused on `patient_profile`, `service_request` and `audit_event`.

Supabase's database linter surfaced two real problems that the PGlite tests
could not, because they come from Supabase's own default grants rather than
from the migration text:

1. Signed-out callers could reach `transition_service_request`,
   `assign_service_request` and `is_clinical_staff` over the REST API. They
   would have failed — each checks `auth.uid()` — but they should not have been
   reachable. Fixed in `0003`.
2. `reject_history_rewrite` had no pinned `search_path`. Fixed in `0003`.
3. Revoking from `anon` and `authenticated` was not enough for the trigger
   functions, which kept the grant Postgres gives to `PUBLIC`. Fixed in `0004`.

The linter now reports only two notices, both deliberate: `audit_event` has no
policies by design, and the three request functions are callable by signed-in
users because that is the API.

### Two-step login for staff

Built this pass, and required rather than optional. A pharmacist signs in with
their number and a texted code, then enters a code from an authenticator app.
The dashboard checks Supabase's assurance level on every page: no second factor
set up sends them to set one up, and a factor they have not used this session
sends them to enter a code.

Patients are deliberately not asked for a second factor. They see only their
own records, and requiring an authenticator app would lock out exactly the
people least able to set one up.

The rule itself is a pure function with its own tests, so "who gets in" is
checked directly rather than inferred from redirects.

Not yet exercised against a live Supabase project: enrolment needs a real
session, and this container cannot reach `*.supabase.co`.

### Auth hardening pass (2026-09-13)

A review of the sign-in foundation against HIPAA / PIPEDA / PHIPA expectations
found three code-level gaps, now closed in migration `0005` plus a small audit
writer in the app:

| Gap | Fix |
|---|---|
| A guest who proved their number kept a stale profile: `is_guest` stayed true, `phone_e164` stayed empty, and `phone_verified_at` was never set by anything | An `AFTER UPDATE` trigger on `auth.users` now mirrors phone, email and the guest flag into the profile and stamps when each channel was proven. Ordinary sign-ins (`last_sign_in_at`) do not touch the profile |
| Nothing recorded an identity change — the moment takeover looks exactly like normal use | The same trigger writes `auth.guest_upgraded`, `auth.phone_changed` and `auth.email_changed` to `audit_event` itself, with masked values only (`***0100`, `***@example.test`). Application code cannot skip it |
| A stolen session could permanently take over an account by changing its sign-in number — with no passwords, the number IS the account | A `BEFORE UPDATE` guard refuses a permanent account changing its own number through the API. Guests proving their first number pass, and the pharmacy acting through the Supabase dashboard still passes — that remains the recovery path (D-29) |

Auth events are now written to the audit trail from the app as well: code
requested/failed, sign-in completed/failed, guest session created, upgrade
started/completed/rejected, OAuth started/completed/failed, sign-out. These
use the new server-only service client (`SUPABASE_SECRET_KEY`) and are
**best-effort by design** — a patient never fails sign-in because telemetry
did; the database trigger is the fail-safe layer. See DECISIONS C-27 to C-31.

Also fixed this pass: the test harness now runs **all five** migrations
(previously only the first two), its `auth.uid()` shim now matches Supabase's
real behaviour when no JWT is present (returns null instead of erroring), and
the `.env.example` the docs referenced now actually exists.

Still true: **audited staff reads of patient records are not written** — the
table and the writer now exist, but no staff read path calls it yet.

| # | Blocker | Blocks | Needed |
|---|---|---|---|
| 1 | ~~No SMS provider~~ → **test number configured** (`+16135550000`, code `123456`, valid to 2027-01-01). Real numbers still need a real SMS service | Production sign-in for real patients | Owner adds Twilio/MessageBird/Vonage credentials in the dashboard (DECISIONS D-7) |
| 2 | ~~The phone provider and anonymous sign-ins are still switched off~~ | — | **Done 2026-09-13**, via the Management API |
| 3 | Google and Apple need credentials in the Supabase dashboard | Those two buttons | Owner sets them up; a step-by-step guide for Google was delivered |
| 4 | ~~No end-to-end sign-in had been run~~ | — | **Done 2026-09-13**: code request + verify against the live project returned a session; the profile row was verified (see "Sign-in is live") |
| 5 | No staff member exists yet, so the dashboard has nobody to let in | Real (non-demo) dashboard access | One row in `staff_membership` after the owner signs in once — I can add it |
| 6 | With one pharmacist, a lost phone locks the pharmacy out of its own inbox, and time away means nobody sees new requests | Safe day-to-day operation | Owner decides a recovery path and what patients see outside working hours (DECISIONS D-29) |

### Sign-in is live (2026-09-13)

The site is deployed at **https://medixly-version-one.netlify.app** (Netlify,
Next.js runtime), connected to `medixly-dev` with the publishable and secret
keys set. Phone provider and anonymous sign-ins are on; a test number
(`+16135550000` / code `123456`) makes the whole flow work without an SMS
account. The phone-changed notification email is also switched on.

The first live sign-up immediately caught a bug no local test could: the auth
service stored the test number **without the leading `+`**, the E.164 check on
`patient_profile.phone_e164` rejected the profile insert, and sign-up failed
with a 500. Fixed in `0006_normalize_phone_at_boundary.sql` — the triggers now
prefix the `+` when it is missing. Verified live after the fix: session issued,
profile row correct (`is_guest = false`, `phone_e164 = '+16135550000'`,
`phone_verified_at` stamped, organization assigned).

Still not exercised live: the guest upgrade flow in the browser, the audit
rows the app writes (the secret key is set, so they should land — confirm
after the first browser sign-in), and staff MFA enrolment.

### Unified sign-in redesign (2026-09-16)

Owner's redesign, built this pass:

- **One field takes an email OR a mobile number.** Phone gets a texted code;
  email gets a magic link (free-tier Supabase cannot put a code in the email
  template without custom SMTP — C-36). The screen stays identical for new
  and returning patients; they diverge only after the code/link is proven.
- **New or incomplete profiles finish at `/sign-in/complete`**: full name plus
  whichever channel the account lacks. A phone is proven immediately (texted
  code); an email attaches lazily via Supabase's confirmation email. Skippable,
  but the next sign-in asks again.
- **Passkeys are on**: "Sign in with Face ID or fingerprint" is its own button
  (discoverable credentials — nothing to type), and confirmed non-SSO accounts
  can enrol from the account page. RP ID is pinned to the Netlify domain;
  passkeys do not work on localhost (C-37).
- **Google accounts land on the completion step** to add their phone number —
  which required relaxing the phone-takeover guard: first attach is now
  allowed, changing an existing number is still blocked (migration 0007, C-38).
- **Apple sign-in removed** (PWA, not a native app — C-39). Guest access stays.

Live config changes this pass (Management API): passkeys enabled with the
Netlify RP ID/origin. The email template change was attempted and refused by
the platform on the free tier — hence the magic-link design.

Test harness note: the e2e server now builds with the Supabase values blanked,
because `NEXT_PUBLIC_*` values are inlined at build time — a developer's
`.env.local` was silently turning the "not connected" suite into a connected
one.

Live verification this pass: phone code path returns `test-otp` and a session
verifies; the email link send answered `over_email_send_rate_limit` — the
built-in mailer's free-tier cap. Email sign-in works mechanically but needs a
custom SMTP provider before it is dependable (D-7); until then the app reports
"too many attempts" honestly when the cap is hit.

### Turning sign-in on

All steps are now done for the development project:

1. ~~Apply the migrations.~~ Done — all six are applied to `medixly-dev`, and
   the pharmacy row exists.
2. ~~Switch on the settings~~ Done — phone provider on (test number
   configured), anonymous sign-ins on. Google and Apple remain until their
   credentials exist.
3. ~~Add the environment values~~ Done — `.env.local` locally, Netlify
   environment variables for the live site, including `SUPABASE_SECRET_KEY`.

### Demonstration

```bash
npm install
npm run dev     # http://localhost:3000
```

- `/sign-in` — number and password, Google, Apple, and guest access.
- Enter `555` and submit: a field error appears, and nothing is sent.
- Enter a valid number and submit: "Sign-in is not connected yet", and the
  page does not pretend to sign you in.
- Opening `/sign-in/code` directly returns you to the number step, because no
  code is in flight.
- `/account/upgrade` — redirects away unless you are actually a guest.
- `/staff` — the pharmacist dashboard. Overview, then **Requests** for the
  queue, then any row for its history and next steps. Every action refuses,
  because it is a demo.
- `/sign-up` no longer exists: there is nothing to sign up for.
- Menu → **Sign in** routes correctly; `/account` shows the session state.

### Encrypted chat (2026-09-24)

Chat message text is sealed in the browser (X25519, HKDF, AES-256-GCM) and the
database stores the envelope only. Migration `0008_encrypted_chat.sql` is the
schema. The private key lives in IndexedDB on the device that created it.

In the unconnected preview, open the patient chat and `/staff/messages/demo`
in the same browser. Each side has its own key. A connected pharmacy uses the
same seal against Supabase: the patient encrypts to the pharmacist's published
public key, and the pharmacist's device opens it. A second device cannot open
history sealed to the first.

Profiles, request rows and the pharmacist's display name are not inside the
seal. End-to-end chat does not, by itself, make Medixly PHIPA, PIPEDA or HIPAA
compliant.

`0008_encrypted_chat` is applied on `medixly-dev`. Row level security is on and
forced for the three new tables, and `chat_message` has an `envelope` column
and no text column.

### OTC shop (2026-09-24)

Choosing OTC opens a search card. A product name or a labelled condition shows
matching products from the pharmacist's Shopify collection. The search stays in
the browser. Nothing is submitted to the pharmacy, and no product is invented
when the store token is missing. See C-44.

### Minor ailment (2026-09-24)

Choosing Minor ailment opens a dropdown of the 28 conditions in Schedule 4 of
O. Reg. 256/24. The choice stays on the card. It does not prescribe a treatment
and it does not create a request.

### Patient requests reach the dashboard (2026-09-26)

Owner decisions this pass: request details are **sealed to the pharmacy's
device** like chat, **guests may submit**, and the development test number
(`+16135550000`) is the pharmacist account for now.

- Finishing a Refill, Transfer, Upload a prescription or Minor ailment card
  submits it: the details are sealed in the patient's browser (the same
  X25519 / AES-256-GCM seal as chat, bound to that request's id) and stored
  through `submit_service_request`. The row keeps only service, status,
  reference (`MX-XXXXX`), who holds it, and the envelope.
- The card says **Submitted** only once the request exists; otherwise
  *Sending*, or *Not sent* with the reason and, where it helps, Try again.
  A sent card is frozen so it cannot drift from what the pharmacy received.
- The dashboard publishes the pharmacist's device key on every page and opens
  a request's details on that device ("Request details"). Another device is
  told plainly that it cannot open them.
- Prescription photos: the file name is sent, the image is not — uploading
  images is not built yet, and the details say so.
- Dashboard restyled in the Liquid Glass design (frosted bar, glass sidebar,
  solid cards for clinical content), light and dark.
- Live database: `0010_vaccine_book`, `0011_sealed_requests` and
  `0012_pin_chat_trigger_search_path` applied to `medixly-dev`; the test
  number has an active `pharmacist` membership.

Tests: 11 database tests for submission (ownership, guests, envelope and
recipient checks, idempotency, no direct insert), unit tests for the details,
the frozen card and a seal/open round trip.

### Retention (2026-09-26)

Owner chose option B (DECISIONS C-45). Migration `0013_retention` adds the
pharmacy's retention policy (default 365 / 365 / 30 days), records holds,
"clear chat" for the patient's own view, and `purge_expired_records()`,
scheduled nightly at 03:17 UTC with `pg_cron` on `medixly-dev`. First live
run deleted nothing (0 / 0 / 0) and was logged. Dashboard: Settings →
Record retention (pharmacist only), a Records hold panel on every request,
and a reminder to document clinical content in the pharmacy system.
Patients: Menu → Privacy, and Menu → Clear chat. 10 database tests.

Pharmacy key backup is built (DECISIONS C-46, migration `0014_key_backup`,
applied to `medixly-dev`): a recovery code saved before the dashboard opens,
and "Restore on this device" on a new one.

### Vaccine booking, phase 1 (2026-09-26)

Plan and scenarios: vaccine build plan, all-scenarios map and pool decision
tree (owner's artifacts). Rules: DECISIONS C-47.

Migration `0015_vaccine_tables` (applied to `medixly-dev`, plus 0015e search
path fix): tables for vaccines, clinic weekdays and sessions, pool entries,
vial groups, direct bookings, waitlist and a message outbox; database
functions for every patient and pharmacist action, each locking the vaccine
row; `vaccine_tick()` every 15 minutes (24-hour timeouts, pool cutoffs,
finished clinic days); seeded six vaccines and the opening week. The booking
page and dashboard read the tables through `src/lib/vaccine/store.ts`; the
local preview still uses the TypeScript engine. 23 database tests with a
pinned clock.

### Vaccine booking, phase 2 (2026-09-27)

Booking moved into the chat. + → Book a vaccine opens a card: choose a
vaccine, then join its vial pool, pick a clinic day, or join the waitlist,
with name, email and phone filled from the patient's profile. A "Your
vaccines" card at the end of the chat shows each place live (place in line,
the proposed day with Confirm / Next vial / Decline and a reply-by countdown,
booked days with Cancel, waitlist with Leave); it refreshes every minute and
after every change. `/vaccines` now opens the chat with the card
(`/?service=VACCINE`); the old booking page is removed.

Calls run as the patient's own session (`src/lib/vaccine/client.ts`), so they
do not need the server secret key. Migration `0016_vaccine_patient_views`
(applied to `medixly-dev`) adds `vaccine_catalog()` (pool sizes, open days and
hours, nobody's details) and `vaccine_my_bookings()` (the caller's own rows).
Without Supabase (demo, tests) the same engine runs on a book kept in the
browser; cancelling is refused there and says so.

### Vaccine booking, phases 3–5 (2026-09-27)

Migration `0017_vaccine_staff` (applied to `medixly-dev`).

- **Pharmacist board** (`/staff/vaccines`, glass style): clinic days with each
  vial, who confirmed, who is still to reply (live countdown), Given / No-show
  on the day; pools in line order; stock; clinic hours; waitlist. A short vial
  (fewer confirmed than doses, nobody left to ask) asks the pharmacist: Go
  ahead, or Move to the next clinic day (everyone offered it with 24 hours to
  reply). Doing nothing means it goes ahead. `vaccine_staff_board()`,
  `vaccine_decide_vial()`. Runs as the pharmacist's own session.
- **Email nudges**: `vaccine_send_notices()` every 5 minutes (pg_cron) sends
  waiting messages through Resend with pg_net. The email only says "open
  Medixly" and has no health details. **Off until the pharmacy adds Vault
  secrets `resend_api_key` and `medixly_email_from`** (a sender on a domain
  verified in Resend); optional `medixly_site_url`.
- **Calendar**: a private iCalendar link (`/api/vaccine-calendar/<token>`)
  made by a pharmacist in Calendar & email, added to Google Calendar via
  From URL. Only the link's hash is stored; making a new link or turning it
  off stops the old one; each read is audited. Names and phones are in the
  feed, so it belongs only in the Workspace account covered by the DPA.

The old `/vaccines` and `/vaccines/respond` pages redirect to the chat; the
server-key vaccine code (`actions`, `store`, `view`, `repository`) is gone.

### Video consultations (2026-09-27)

Migration `0018_video_calls` (applied to `medixly-dev`). + → Video
consultation: the patient chooses as soon as possible, later today, or a time
they write. The pharmacist sees the request in Video and presses Start call;
it rings in the patient's chat wherever they are (Join / Not now). The call is
a direct WebRTC connection (`src/lib/video/rtc.ts`): each side sends its
connection description once (all candidates gathered first), so the 1–2 s
database check is enough. Mute, camera off, switch camera, end. Rings stop
after 90 seconds (missed; the request stays open), requests expire after 24
hours, and a forgotten call ends after 3 hours (`video_tick()` every minute).
Nothing is recorded; offer and answer are cleared when the call ends.

Relay: `/api/video/ice` gives signed-in users STUN plus a TURN relay when
configured: `VIDEO_TURN_URLS` + `VIDEO_TURN_SECRET` (own coturn, e.g. in
Canada) or `CLOUDFLARE_TURN_KEY_ID` + `CLOUDFLARE_TURN_KEY_TOKEN`. Without
one, calls on strict networks (some mobile data, hospital or office wifi) may
not connect.

### Next exact action

Sign in on the deployed site from a patient device and from the pharmacist's
device, send one message, and confirm the stored `chat_message.envelope` does
not contain the words that were typed.
