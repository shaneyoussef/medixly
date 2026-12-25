# Decisions

_Last updated: 2026-11-04._

The owner's product, clinical and design decisions, and the questions still
open. Each decision has a stable ID (`C-xx` confirmed, `D-xx` open) that code
comments and other documents refer to. Add new decisions at the end of
section 2 with the next free number; never renumber.

## 1. Confirmed requirements (from the owner's brief, revision 4)

These are settled and must not be reopened.

- Backend direction: **TypeScript + React/Next.js + managed Supabase**. The
  earlier AWS-assembly proposal is closed.
- Hosted Supabase project region: **Canada Central**.
- Chat is the home screen and the primary activity timeline.
- Structured service pattern: choose service → Send → fill card → review →
  explicit Submit. Send opens the service; it never submits the clinical form.
- All eleven services ship at full launch. No partial-service public launch.
- **No AI processing** of patient messages, prescriptions, questionnaires,
  clinical information or voice content. Deterministic rules and human review
  only.
- Unfinished card fields live in memory only: no server drafts, no
  localStorage, no IndexedDB.
- Clinical card answers become visible to the pharmacy only after submission.
- Individual accounts only. Caregiver/child access is deferred, not excluded.
- Microphone, payments, caregiver arrangements, budget and launch date remain
  deferred.
- Encryption for chat message text is **end-to-end** (C-40). Everything else
  remains TLS plus encryption at rest. Do not claim PHIPA/PIPEDA/HIPAA
  compliance from the stack alone.
- Ontario first, owner's pharmacy first.

## 2. Accepted recommendations applied in this build

| # | Decision | Why |
|---|---|---|
| A-1 | New Next.js 16 App Router project with TypeScript strict mode | The repository was empty, so the "preserve existing frontend" path did not apply |
| A-2 | Tailwind v4 with Medixly design tokens in `globals.css` | Brand colours live in one place and can be re-themed per pharmacy later |
| A-3 | Light theme only for now | Avoids shipping unreviewed contrast pairings in clinical cards |
| A-4 | All visible English text isolated in `src/lib/i18n/strings.ts` | Translation later without touching component logic |
| A-5 | Service identifiers frozen in `src/lib/services/registry.ts` | They are persisted values referenced by every state machine |
| A-6 | Every service carries a `buildState`; unbuilt ones open an inert, labelled placeholder card | The prototype can never look like a working clinical submission |
| A-7 | A standing "Development preview" banner sits under the header | Same reason, at the app level |
| A-8 | Send is made idempotent by a client-generated id plus a press guard | Double taps and retries must produce one entry, and later one request |
| A-9 | Chat state is a pure reducer with no persistence | Makes the "memory only" rule testable rather than aspirational |
| A-10 | Discarding a card requires an explicit confirmation | Interim safe behaviour while the discard boundary is undecided (see D-2) |
| A-11 | Browser storage holds exactly one non-clinical boolean (coachmark dismissed) | Honours the no-draft-retention rule while still making the coachmark first-use |
| A-12 | Playwright runs against a mobile viewport by default | Patients are mobile-first, so the default check should be a phone |
| A-13 | `interactiveWidget: "resizes-content"` plus a `100dvh` flex shell | The on-screen keyboard shrinks the layout instead of covering Send |
| A-14 | Supabase client libraries installed in section C alongside the first real server route | Avoided unused code in the baseline pass |
| C-1 | A guest is a **real anonymous Supabase user**, not an unauthenticated request | Guest rows are then owned by an identity and protected by the same policies as everyone else's |
| C-2 | ~~Password rule~~ — **superseded by C-18** | — |
| C-3 | Mobile numbers normalised to E.164, Canadian numbers assumed for bare 10 digits | `613 555 0100` and `+1 613 555 0100` must be the same account, not two |
| C-4 | A patient's own update right is a **column-level grant**, not a blanket update policy | Row Level Security cannot restrict columns; without this a patient could set their own `phone_verified_at` or change pharmacy |
| C-5 | `audit_event` has no policies at all | Only the server's own key writes it, and nobody reads it through the API |
| C-6 | Form validation runs **before** the "is the backend configured" check | The patient gets useful field errors either way, and an invalid payload is never sent anywhere |
| C-7 | Session identity comes from `supabase.auth.getUser()`, never from reading a cookie | The token is verified by Supabase rather than trusted locally |
| C-8 | The post-sign-in destination is forced to a same-site path | A crafted link cannot bounce a signed-in patient to another site |
| C-9 | Row Level Security is tested against a real PostgreSQL (PGlite) running the actual migration file | Policies that are only read, not executed, are not tested |
| C-10 | `/` and `/account` are marked `force-dynamic` | They depend on the session, so they must never be served as a page built before that session existed |
| C-11 | ~~Self-service password reset~~ — **superseded by C-18**: with no passwords there is nothing to reset | Removed |
| C-12 | A reset reply is identical whether or not the number has an account | Otherwise the form becomes a way to discover who is a patient here |
| C-13 | The number being reset is held in a short-lived httpOnly cookie, never in the URL | Personal details must not appear in links, history, logs or analytics |
| C-14 | ~~Changing a password signs out other devices~~ — **superseded by C-18** | — |
| C-18 | **No passwords anywhere.** A patient enters their mobile number and a texted code — owner's decision, 2026-09-12 | One field, one code. The same screen serves a new patient and a returning one, so there is no sign-up, no password rules, and no password to reset, forget, reuse or leak |
| C-19 | Sign-in and sign-up are the same screen and the same action | It cannot reveal whether a number already belongs to a patient here, and it removes a whole decision from the patient |
| C-20 | The guest upgrade drops its password step too | It is now confirm-your-number only, matching C-18 |
| O-1 | The pharmacist dashboard was built before the first patient service — owner's decision, 2026-09-12 | It runs on labelled synthetic requests until Refill exists to create real ones |
| O-2 | One request lifecycle for all eleven services, defined once | A service may add its own detail, but none can invent a transition |
| O-3 | The dashboard's buttons are generated from that lifecycle, and a test compares it against the SQL | A pharmacist can never be offered a change the server refuses |
| O-4 | Status changes go through a database function, never a direct write | A server bug cannot skip the actor check or the legality check |
| O-5 | `request_event` is append-only, enforced by a trigger | A correction is a new entry; nobody rewrites what happened, the pharmacy included |
| O-6 | Starting work assigns the request to you, but never takes it from a colleague | Silent reassignment is how work gets dropped |
| O-7 | "Late" counts only time waiting on the pharmacy | Time waiting on a patient is not the pharmacy's delay |
| O-8 | Overdue threshold set to 4 hours as a placeholder | Staffed hours and the response promise are still open (D-14) |
| O-9 | **One pharmacist has dashboard access** — owner's decision, 2026-09-12 | The dashboard adapts: no "Unassigned", no "Mine", no assignment panel. It shows the shape of the work (New, In progress, Waiting on patient, Late) instead of who owns it |
| O-10 | The database still models a team; only the interface adapts | Driven by a live count of active clinical staff, so the assignment controls reappear on their own the day a second pharmacist joins — no rewrite, no migration |
| O-11 | Patients are told who their pharmacist is, never asked to choose | With one pharmacist a picker is a decision with one answer |
| C-21 | **Two-step login is required for staff, not offered** | A pharmacist can see every patient. With no passwords, the phone alone is one factor; an authenticator app is the second |
| C-22 | The second factor is an authenticator app (TOTP), not a second text message | A texted code to the same phone is not a second factor — one stolen phone would still be enough |
| C-23 | A staff member with no second factor is sent to set one up before the dashboard opens | "Enforce for all users", the strictest of Supabase's three options |
| C-24 | Someone who has a factor but has not used it this session is sent to enter a code, not shown an error | A closed tab or a long-idle session is normal, not an attack |
| C-25 | Patients are **not** asked for a second factor | They see only their own records, and a texted code is already possession-based. Requiring an authenticator app would lock out the people least able to set one up |
| C-26 | Removing the only authenticator is deliberately not a button | With one pharmacist it would lock the pharmacy out of its own dashboard |
| C-27 | The profile mirrors the auth record: an `AFTER UPDATE` trigger on `auth.users` syncs phone, email and the guest flag, and stamps when each channel was proven | A guest upgrade left the profile stale forever — the account worked, but the record of who proved what and when did not exist |
| C-28 | Identity changes (`auth.guest_upgraded`, `auth.phone_changed`, `auth.email_changed`) are written to `audit_event` by the database trigger itself | The moment a takeover looks exactly like normal use must be recorded in a way an application bug cannot skip |
| C-29 | A permanent account cannot change its own sign-in number through the bare auth API; the pharmacy acting through the Supabase dashboard still can | With no passwords, the number IS the account — a stolen session was a permanent takeover. The dashboard path stays open as the D-29 recovery route. A dedicated re-verification flow will replace the guard when a change-number screen is built |
| C-30 | App-level auth events (code requested/failed, sign-in completed/failed, guest created, upgrade steps, OAuth, sign-out) are written with the service key, best-effort: failures go to the server console and never block the patient | A patient must not be told sign-in failed because telemetry did; the trigger layer (C-28) is the fail-safe |
| C-31 | Audit details carry masked identifiers only — last four of a number, domain of an email — never the full value | The trail must be correlatable for forensics without becoming a second copy of patient data |
| C-32 | The triggers normalize a phone that arrives without the leading `+` before writing `phone_e164` | Found by the first live sign-up: the auth service stored a test-OTP number as `16135550000`, the E.164 check rejected the profile insert, and sign-up failed with a 500. The database is the last line of defence; the app keeps sending canonical E.164 |
| C-33 | The built-in phone-changed notification email is switched on | Accounts that carry an email (Google/Apple sign-ins) now get told if their sign-in number changes — part of the takeover hardening in C-29 |
| C-34 | **Sign-in is one field that takes an email OR a mobile number** — owner's decision, 2026-09-16 | One field, one code (or link). The same screen still serves new and returning patients |
| C-35 | New and returning patients diverge only AFTER the code is proven: an unfinished profile (no name, or a missing second channel) is sent to `/sign-in/complete` | Branching at the identifier step would reveal who is a patient here (C-19). After verification, the person has already proven control of the channel |
| C-36 | **Email sign-in is a magic link, not a code** | Free-tier Supabase cannot put a `{{ .Token }}` code in the email template without a custom SMTP provider. The link lands on `/auth/callback`, same as Google. Phone stays a texted code. Revisit when a real SMTP provider exists (D-7) |
| C-37 | **Passkeys (Face ID / device lock) are offered** — experimental Supabase feature; RP ID pinned to `medixly-version-one.netlify.app` | One-tap returning sign-in. Enrolment is offered on the account page to confirmed, non-SSO accounts only (Supabase cannot register passkeys for guests or Google accounts). Changing the RP ID later invalidates every passkey, so a custom domain should land before broad rollout |
| C-38 | The phone guard now allows a FIRST attach (null → number) and still blocks changing an existing number | Google accounts arrive with no phone and need to add one (C-29's takeover risk was about phone-anchored accounts; an email-anchored account stays reachable by email, and the change emails the patient) |
| C-39 | **Apple sign-in removed** — owner's decision, 2026-09-16 | Medixly is a PWA, not a native App Store app, so Apple's "offer Apple if you offer Google" rule (guideline 4.8) does not apply. It must return if the app is ever wrapped natively |
| C-40 | **Chat message text is end-to-end encrypted** — owner's request, 2026-09-24 | The browser seals each message with X25519 and AES-256-GCM before it is stored. The server keeps the ciphertext and the public keys. The private key stays in IndexedDB on the device that created it. Profiles, requests and staff names are not inside that seal. A second device cannot open history sealed to the first, because the private key is never uploaded. This does not make the product PHIPA, PIPEDA or HIPAA compliant |
| C-44 | **OTC search shows the pharmacist's Shopify shelf** — owner's request, 2026-09-24 | Choosing OTC opens a search card. The patient types a product name, or a condition already written on a product as its name, brand, type, or tag. Matching stays in the browser. The server sends the allowlist collection and does not receive the search. A symptom that is not on a product finds nothing, because mapping a complaint to a product is a pharmacist's job. No Shopify script is loaded. Pictures come only from Shopify's image host. The card does not create a request, and a later order must not send the reason for the purchase to Shopify. This does not make the product PHIPA, PIPEDA or HIPAA compliant |
| C-45 | **Retention of chat and requests: option B** — owner's decision, 2026-09-26 | The pharmacy (custodian under PHIPA) documents clinically relevant content in its own pharmacy system; Medixly keeps chat messages for 365 days after sending, closed requests for 365 days after closing, and guest accounts that never sent anything for 30 days (each configurable by a pharmacist, within bounds). A nightly `pg_cron` job purges what has expired and writes counts — never content — to `audit_event`. A records hold (access request, complaint, College or IPC review) stops deletion for that patient until released (PHIPA s. 13(2)). Patients cannot delete the pharmacy's copy; they can clear the chat from their own view. Individual staff cannot delete: the purge is the only path, and history stays append-only otherwise. Grounded in PHIPA s. 13 (secure retention and disposal), PIPEDA Sch. 1 Principle 4.5 (minimum and maximum periods, destroy when no longer needed), and the IPC's guidance that PHI in messaging is kept only as long as needed. Still requires: a pharmacy key backup, because a lost pharmacist device makes sealed history unreadable and unproducible on an access request |
| C-46 | **Pharmacy key backup: a recovery code** — owner-approved plan, 2026-09-26 | The pharmacist's private key is encrypted on the device (PBKDF2-SHA256, 600 000 iterations → AES-256-GCM, bound to the user and public key) under a 25-character recovery code shown once. Only that ciphertext is stored (`key_backup`); the code and the private key never leave the device. A clinical staff member must save the code before the dashboard opens; on a new device, the code restores the same key pair so all sealed history opens again. Saving and restoring are written to `audit_event` without key material. Keep the code offline (password manager or the pharmacy safe). Without the code and the original device, recovery needs an administrator and earlier history stays sealed — there is deliberately no reset button |
| C-47 | **Vaccine booking rules and storage** — owner's decisions, 2026-09-26 | Vaccine booking moves from one JSON record to real tables (migration 0015) with every change in a database function that locks the vaccine first, so the last dose or spot goes to exactly one person. Pools: proposed as soon as a vial fills, or at the cutoff 24 hours before the next clinic day for whoever joined before it (even 1 or 2); each reply window is 24 hours, never past clinic opening; decline, change, no reply and cancel-after-confirm refill from the pool first in first out, and a newcomer takes an open spot; a vial nobody confirms returns to stock. Few confirmed: the pharmacist decides (dashboard, phase 3). Direct vaccines: daily limit and total stock, Flu High Dose needs an "I am 65 or older" tick, duplicates refused. The pharmacist records Given / No-show. Messages go to an outbox (sent in phase 4 as a chat card plus an email nudge). Calendar events will carry names and contact details on the pharmacy's Google Workspace account (phase 5). The old /vaccines page retires in phase 2, when booking moves into chat cards. Vaccine records follow the closed-request retention period and records holds |
| C-48 | **Vaccine short vial, email and calendar** — 2026-09-27 | A short vial (fewer confirmed than doses, nobody left in the pool) is the pharmacist's call: Go ahead, or Move everyone to the next clinic day with 24 hours to reply; with no decision it goes ahead. Email nudges carry no health details ("open Medixly" only), are sent from the database through Resend, and stay off until the pharmacy stores its own key. Calendar is a private iCalendar subscription the pharmacist adds to the Workspace calendar covered by the DPA: only its hash is stored, it can be replaced or turned off at any time, and every read is audited. Vaccine screens use the signed-in user's own session, never the server secret key |
| C-49 | **Video consultations** — 2026-09-27 | One-to-one WebRTC call directly between the patient's and the pharmacist's devices, encrypted end to end by WebRTC (DTLS-SRTP); no video company hosts the call. The patient asks from the chat (as soon as possible, later today, or a time they write); only a pharmacist starts the call, which rings in the patient's chat. Nothing is recorded. The server holds the two connection descriptions only while a call is set up and clears them when it ends; the call record keeps who, when and how long, and follows the closed-request retention period. A relay (TURN) is optional: the pharmacy's own relay in Canada, or Cloudflare's; media stays encrypted through either |
| C-50 | **Status notes are end-to-end encrypted** — 2026-09-30 | A pharmacist's note when asking for more information or declining a request is sealed on the pharmacy device and delivered to the patient's chat as an encrypted message; request_event keeps only the message id, and a check constraint refuses any new plain-text note. Before this, notes were stored readable and the patient never saw them. What remains readable by design: request type, status, reference and dates; the patient profile; vaccine bookings; video call records; vaccine email addresses; the calendar feed |
| C-51 | **One address for website, app and dashboard** — owner's request, 2026-11-04 | The website is the home page (`/`), the patient app lives at `/chat` and the pharmacist dashboard at `/staff`. The website links to both; the app menu links back to the website. All three use the `medixly-dev` test database until a production project exists |
| C-52 | **The app uses the website's "Collage" look** — owner's choice of Look B, 2026-11-04 | Playfair Display headlines, Inter body, paper `#FCF8EE`, ink, website blue and yellow labels; ink-outlined cards with a hard shadow; colour circles as decoration on the home screen and menu only. Applies to the patient app and the dashboard. See `docs/DESIGN.md` |
| C-53 | **New homepage: "Hang up. Message your pharmacist."** — owner's choice, 2026-12-23 | Baby blue opening with a glossy yellow phone, chosen over the photo-based idea and over yellow, bright blue, green and pink openings. Replaces the "Still on hold" scroll story and its hold music. The app demo stays, behind "Try the app demo". See `docs/WEBSITE.md` |
| C-54 | **Homepage starts the conversation: "Just message your pharmacist."** — owner's choice, 2026-12-25 | Builds on C-53. The app's message box replaces the button in the opening, each service opens to a bubble that starts it in the app, and the sample chats and app demo are gone. No wording about cost, because the pharmacy's website may not advertise it. A typed message reaches the chat through the browser tab, never the web address. See `docs/WEBSITE.md` |
| C-55 | **The app and dashboard wear the new website's look** — owner's request, 2026-12-25 | Replaces C-52. Plain white home screen with no pictures (owner, same day), mist cards on white, ink buttons, gold patient messages and late requests, ink menus and sidebar. Wording and behaviour are unchanged. See `docs/DESIGN.md` |
| C-43 | **Minor ailment opens a dropdown of the 28 Ontario conditions** — owner's request, 2026-09-24 | The list is Schedule 4 of O. Reg. 256/24, as published by the Ontario College of Pharmacists and in effect 1 July 2026. The patient chooses one. The choice stays on the open card. It does not prescribe a treatment and it does not create a request. A pharmacy may still choose not to assess every condition |
| C-15 | A guest who creates an account **keeps their earlier requests, after proving the number by texted code** — owner's decision, 2026-09-12 | Built |
| C-16 | The guest's own anonymous user *becomes* the permanent account | Nothing is merged: the record owner never changes, so there is no matching on name, date of birth or device — exactly what the brief forbids |
| C-17 | If the number already belongs to an account, the upgrade stops and offers sign-in instead | Merging into an existing account on the strength of a typed number would hand one person another person's records |

## 3. Open decisions

Ordered by which section they block. Nothing here has been invented in code —
each open item either has a labelled interim behaviour or is simply absent.

### Blocking build section C (identity, permissions, files, requests)

| # | Question | Interim behaviour | Affects |
|---|---|---|---|
| D-1 | Is the existing Supabase project `shaneyoussef's Project` (`vejzchchrliqrlzlepkc`, ca-central-1) a **synthetic development** project we may use, or should a separate development project be created? | **Still unanswered.** Nothing has been written to it; the migration is written but not applied. | C, D and everything after |
| D-2 | What exactly counts as "leaving" an unfinished card — closing the card, opening another service, backgrounding the tab, or reloading? | Explicit confirm-to-discard; a reload always loses the card because nothing is stored | B, C, D |
| D-3 | Must guests verify by SMS before a clinical submission, and how may a returning guest safely reach past requests? | Guests can use the shell; no submission exists yet | C, D |
| D-4 | Must Google / Apple sign-ins also verify a phone number? | Both buttons work, but a Google or Apple account currently arrives with no verified number | C |
| D-5 | Who resolves ambiguous patient duplicates, and by what rule? | Not implemented. Merging must never rely on similar name, DOB or device. | C |
| D-6 | Who hosts the Next.js app and its server routes? Supabase is not the web host. Any server that handles patient data enters the vendor and data-flow review. | Local development only | C, and production for every section |
| D-7 | Which SMS provider? **Now load-bearing**: with no passwords, texting the code is the only way in besides Google and Apple. Also email provider and browser push. | Not implemented — every sign-in path says so plainly | C, E, O |

### Blocking build section B sign-off

| # | Question | Interim behaviour |
|---|---|---|
| D-8 | New Chat, or one continuous timeline? | One continuous timeline |
| D-9 | If the preferred pharmacist is unavailable, does the patient wait or get offered another? | A notice says another pharmacist can pick the request up |

### Blocking build section D (Refill)

| # | Question | Interim behaviour |
|---|---|---|
| D-10 | Exactly which patient identity fields are required from a guest versus a signed-in patient? | Not implemented |
| D-11 | Partial fulfilment policy, and how it is shown to the patient | Not implemented |
| D-12 | Cancellation cutoffs once pharmacy processing has started | Not implemented |
| D-13 | Delivery charges and payment | Not implemented. No paid status will be fabricated. |

### Later sections

| # | Question | Section |
|---|---|---|
| D-14 | Staffed hours, response promise and urgent-help wording | E |
| D-15 | Message edit/delete visibility and retained history | E |
| D-16 | Shopify store credentials and catalogue scope; who handles returns and refunds | I |
| D-17 | Vaccine consent requirements, attendance windows, group-approval policy | J |
| D-18 | Named clinical author and approver for minor-ailment questionnaires | K |
| D-19 | Video provider, and whether consultations are immediate, scheduled or both | L |
| D-20 | Supported co-payment programs and whether signatures are required | M |
| D-21 | Delivery and pickup operations: staff or courier, service area, accepted items | N |
| D-22 | Staff roles, assignment policy, retention ownership, New Chat / archive behaviour | O |
| D-27 | What is the real overdue threshold, and does it differ by service? Currently 4 hours everywhere. | O |
| D-28 | Should a pharmacist be able to reassign a request away from a colleague who is holding it, or only claim unassigned ones? | Deferred while there is one pharmacist | O |
| D-29 | **Single point of failure.** With one pharmacist, losing that phone loses access to the whole inbox, and time away means nobody sees new requests. What is the recovery path, and what do patients see outside working hours? | C, O |

### Structural

| # | Question | Affects |
|---|---|---|
| D-23 | Does future expansion mean more staff inside the same pharmacy, or independent pharmacies with their own data? | The whole schema. Every table is being designed with an organisation boundary so either answer stays possible, but the answer changes authorization design and should come before section C persistence. |

## 4. Conflict to resolve

The account's existing **Medixly web-builder skill** describes an earlier
version of this product: a marketing-style landing page with forms that email
patient details to the pharmacy through Hushmail, and that state PIPEDA
compliance on the page.

That conflicts with the current brief in three ways:

1. Architecture — the brief stores clinical data in Supabase behind Row Level
   Security, not in email.
2. Experience — the brief makes chat the home screen and forbids permanently
   listing all services on it.
3. Claims — the brief says not to claim PIPEDA/HIPAA compliance from the
   technology alone.

**Applied for now:** the current brief wins on architecture, experience and
compliance wording. The useful domain content from that skill (service list,
vaccine vial sizes, the sixteen minor-ailment conditions, pharmacy details,
professional healthcare aesthetic) is being reused.

**D-24 — needs the owner's answer:** should secure email delivery (Hushmail)
remain part of the design as a notification channel, or is it replaced by
in-app plus generic notifications? This affects sections E and O.
