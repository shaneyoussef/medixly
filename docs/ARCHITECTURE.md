# Architecture

_Last updated: 2026-11-04._

This document explains how Medixly is put together: the moving parts, how a
request travels from a patient to a pharmacist, where data lives, and which
security controls exist today versus which are still to come. Product
decisions referenced as `C-xx` / `D-xx` are recorded in
[`DECISIONS.md`](DECISIONS.md).

## Contents

1. [System overview](#1-system-overview)
2. [Technology](#2-technology)
3. [Routing: one address, three surfaces](#3-routing-one-address-three-surfaces)
4. [How a request travels](#4-how-a-request-travels)
5. [End-to-end encryption](#5-end-to-end-encryption)
6. [Data model](#6-data-model)
7. [Sign-in and staff access](#7-sign-in-and-staff-access)
8. [Integrations](#8-integrations)
9. [Environments](#9-environments)
10. [Security model](#security-model)

---

## 1. System overview

```mermaid
flowchart TB
    subgraph Browser["Browser (patient phone or pharmacy computer)"]
        W["Website (static HTML)"]
        PA["Patient app (React)"]
        SD["Pharmacist dashboard (React)"]
        K[("Device key store<br/>IndexedDB")]
        PA --- K
        SD --- K
    end

    subgraph Netlify["Netlify"]
        N["Next.js server<br/>pages, server actions, /api routes, proxy.ts"]
    end

    subgraph Supabase["Supabase (ca-central-1)"]
        AUTH["Auth<br/>phone/email codes, Google, passkeys, guests, MFA"]
        PG[("Postgres<br/>Row Level Security on every table")]
    end

    W --> N
    PA <--> N
    SD <--> N
    N <--> AUTH
    N <--> PG
    PA <-. "sealed envelopes (RLS-scoped client)" .-> PG
    SD <-. "sealed envelopes (RLS-scoped client)" .-> PG
    PA <-. "WebRTC video, peer to peer" .-> SD
```

Three principles shape everything else:

1. **The database decides who sees what.** Every table enables Row Level
   Security and denies by default. The browser's key identifies the project;
   it is not permission. Policies and `security definer` functions are the API.
2. **Clinical text never exists in plaintext outside the two devices.** Chat
   messages, request details and pharmacist notes are sealed in the browser.
3. **The app never pretends.** If a dependency is not connected (database,
   SMS, Shopify) the screen says so. A placeholder never looks like a working
   clinical submission.

## 2. Technology

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript, `strict` | |
| Framework | Next.js 16 (App Router), React 19 | `AGENTS.md` notes this version differs from older Next.js; check `node_modules/next/dist/docs/` before using an API |
| Styling | Tailwind CSS v4 + design tokens in `public/landing/tokens.css` and `src/app/globals.css` | See [`DESIGN.md`](DESIGN.md) |
| Fonts | Fraunces, DM Sans, DM Mono | The website's own files, bundled with `next/font/local`; no external font requests |
| Validation | Zod | One schema shared by form and server action |
| Auth and data | Supabase (`@supabase/ssr`, `@supabase/supabase-js`) | Project `medixly-dev`, region `ca-central-1` |
| Crypto | Web Crypto API | X25519 + HKDF + AES-256-GCM |
| Video | WebRTC | Direct, encrypted (DTLS-SRTP); the server only relays connection details |
| Hosting | Netlify (`@netlify/plugin-nextjs`) | Builds `main` |
| Tests | Vitest, Testing Library, PGlite, Playwright | See [`../tests/README.md`](../tests/README.md) |

## 3. Routing: one address, three surfaces

| URL | What renders | Source |
|---|---|---|
| `/` | The website | `public/landing/index.html`, served by a rewrite in `next.config.ts` |
| `/chat` | Patient app home: the conversation | `src/app/chat/page.tsx` → `ChatShell` |
| `/sign-in`, `/sign-in/*` | Sign-in and profile completion | `src/app/sign-in` |
| `/profile`, `/activity`, `/account` | Patient's own details, requests and account | `src/app/*` |
| `/vaccines`, `/vaccines/respond` | Vaccine booking entry points (open the chat card) | `src/app/vaccines` |
| `/privacy` | Privacy notice | `src/app/privacy` |
| `/staff/*` | Pharmacist dashboard | `src/app/staff` |
| `/api/feedback` | Website feedback (anonymous) | `src/app/api/feedback/route.ts` |
| `/api/shop/products` | The over-the-counter shelf from Shopify | `src/app/api/shop` |
| `/api/video/ice` | Network relay details for video calls | `src/app/api/video/ice` |
| `/api/vaccine-calendar/[token]` | A booking as a calendar file | `src/app/api/vaccine-calendar` |
| `/auth/callback` | Return point for Google and email links | `src/app/auth/callback` |

The dashboard has two route groups:

- `staff/(access)`: the gates in front of the dashboard (`verify` for the
  second factor, `security` to set one up).
- `staff/(dashboard)`: the dashboard itself, behind those gates
  (`inbox`, `messages`, `vaccines`, `video`, `settings`, …).

`src/proxy.ts` runs on every request (Next.js middleware). It refreshes the
Supabase session cookie and nothing else. It never decides access; that is
Row Level Security plus a server-side check.

## 4. How a request travels

Every service (refill, transfer, …) shares one lifecycle, defined once in
`src/lib/requests/status.ts` and enforced again by the database function
`transition_service_request`. The dashboard's buttons are generated from the
same table, so what a pharmacist can click and what the server permits cannot
drift apart.

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED: patient sends
    SUBMITTED --> IN_PROGRESS: staff
    SUBMITTED --> NEEDS_INFO: staff (note required)
    SUBMITTED --> REJECTED: staff (note required)
    SUBMITTED --> CANCELLED: patient
    NEEDS_INFO --> SUBMITTED: patient answers
    NEEDS_INFO --> IN_PROGRESS: staff
    NEEDS_INFO --> REJECTED: staff (note required)
    NEEDS_INFO --> CANCELLED: patient
    IN_PROGRESS --> READY: staff
    IN_PROGRESS --> NEEDS_INFO: staff (note required)
    IN_PROGRESS --> REJECTED: staff (note required)
    READY --> COMPLETED: staff
    READY --> IN_PROGRESS: staff (note required)
    COMPLETED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

End to end:

1. **Patient fills a card** in the chat (`src/components/chat/cards/*`). The
   answers stay in memory on the device until they press Send.
2. **The details are sealed** in the browser (`src/lib/requests/submit.ts`,
   `src/lib/crypto/e2e.ts`) to the pharmacy's public key.
3. **The request row is created** with only what the queue needs (service,
   status, reference, owner). The sealed details are stored alongside it
   (migration `0011`). A client-supplied idempotency key stops a retried send
   from creating a duplicate.
4. **The pharmacist sees it** in the dashboard queue (`src/lib/staff/queue.ts`),
   opens it, and the details are unsealed on their device.
5. **Status changes** go through `transition_service_request`, which checks
   the caller and the legality of the move, and writes an append-only
   `request_event`. A note (for "needs info" or "cannot do this") is sealed to
   the patient (migration `0019`).
6. **The patient sees the update** in the chat and on `/activity`.

## 5. End-to-end encryption

Implemented in `src/lib/crypto/e2e.ts` (decision C-40).

- Each device creates an X25519 key pair. The **private key never leaves the
  device** (`src/lib/crypto/keyStore.ts`, IndexedDB). The public key is
  published to `device_public_key`.
- A message key is derived with HKDF from the sender's private key and the
  recipient's public key, and the content is sealed with AES-256-GCM.
- The database stores the **envelope** only. It has no column for message
  text, and `post_sealed_message` refuses an envelope that carries one.
- **Pharmacist key recovery** (migration `0014`, C-46): the pharmacist's
  private key can be backed up encrypted under a recovery code they keep
  offline. The server holds only that ciphertext.
- **Without a database** (local development), two tabs in the same browser
  exchange envelopes over a `BroadcastChannel` (`src/lib/chat/demoBus.ts`).
  Nothing is delivered to a pharmacy.

What is sealed: chat text, request details, pharmacist status notes.
What is not sealed (the queue needs it): which service, the status, timestamps
and who the request belongs to. Profile fields (name, contact, delivery
details) are protected by Row Level Security, not by the seal.

## 6. Data model

The schema is built up in `supabase/migrations/`, one numbered file per
change. Grouped by area:

| Area | Main tables / functions | Migrations |
|---|---|---|
| Identity | `organization`, `patient_profile`, `staff_membership`, `audit_event` | 0001, 0005–0007 |
| Requests | `service_request`, `request_event`, assignment; `transition_service_request`, `assign_service_request` | 0002, 0011, 0019 |
| Encrypted chat | `device_public_key`, `chat_message` (envelopes); `post_sealed_message` | 0008, 0012 |
| Delivery details | delivery fields on the patient profile | 0009 |
| Retention | scheduled deletion of chat and requests per the pharmacy's policy | 0013 |
| Key backup | encrypted private-key backups | 0014 |
| Vaccines | vaccines, clinic sessions, pools, vial groups, bookings, waitlist, staff board | 0010, 0015–0017 |
| Video | call signalling (offer/answer only) | 0018 |
| Website | `site_feedback`; `submit_site_feedback` | 0020, 0021 |
| Hardening | function grants, `search_path` pinning | 0003, 0004, 0012 |

Every table is scoped to an `organization`, so more staff in one pharmacy, or
more pharmacies later, need no restructuring (D-23).

The per-migration summary is in [`../supabase/README.md`](../supabase/README.md).

## 7. Sign-in and staff access

There are **no passwords** in Medixly. A patient proves who they are with one
of:

- a six-digit code sent to their mobile number (needs an SMS provider in
  Supabase), or a link sent to their email;
- Google;
- a passkey (Face ID / device lock), offered after a first sign-in (C-37);
- **guest**: a real anonymous Supabase user. A guest keeps their requests when
  they later add a number.

Flow (`src/lib/auth/actions.ts`):

```
/sign-in → one field → Zod decides email or phone (E.164)
        → signInWithOtp → /sign-in/code (or the email link → /auth/callback)
        → missing name or second channel? → /sign-in/complete
        → done
```

`getViewer()` (`src/lib/auth/session.ts`) is the one place the server asks
"who is this?". It verifies the token with Supabase rather than trusting a
cookie.

**Staff** have a `staff_membership` row with a role. Clinical roles can open
patient records; configuration admins cannot (`src/lib/staff/access.ts`).
A **second factor is required** for staff (`src/lib/staff/mfaGate.ts`): a
pharmacist can see every patient in the pharmacy, so an authenticator app is
mandatory, not optional. Deactivating a membership removes access at once.

## 8. Integrations

| Service | Used for | Receives | Without it |
|---|---|---|---|
| Supabase | Auth and database | Everything above, under RLS | App says "not connected"; dashboard shows a labelled demo |
| SMS provider (via Supabase) | Sign-in codes by text | Phone number, a code | Phone sign-in cannot send codes |
| Shopify Storefront | Over-the-counter shelf | Nothing from the patient: the shelf is fetched, matching happens in the browser | OTC card says the shop is not connected |
| STUN/TURN (via `/api/video/ice`) | Connecting video calls through networks | Encrypted media only | Calls may fail on strict networks |

No AI system is given patient messages, files, questionnaires or voice.

## 9. Environments

| Environment | Database | Where |
|---|---|---|
| Local | `medixly-dev` if `.env.local` is filled in, otherwise none (preview mode) | `npm run dev` |
| Deployed test | `medixly-dev` | <https://medixly-version-one.netlify.app> |
| Production | **Not created yet** | To be set up before any real patient uses Medixly |

`medixly-dev` holds synthetic data only. The owner's other Supabase project
is not used by Medixly.

---

## Security model

### In place

- Row Level Security on every table, denying by default; exercised against a
  real PostgreSQL in `tests/db/` on every test run.
- Patients cannot verify their own contact channel, change pharmacy or forge a
  profile: enforced by column grants, not by trusting the client.
- Clinical access is separate from configuration access.
- Staff must use a second factor.
- Session identity is verified with Supabase on every server render;
  post-sign-in redirects are restricted to same-site paths.
- End-to-end encryption of chat text, request details and pharmacist notes.
- Identity changes are written to `audit_event` by the database itself, with
  masked values. Auth events are appended by the server using the secret key,
  the only thing that key is used for (`src/lib/supabase/admin.ts`).
- Retention: chat and requests are deleted on the pharmacy's schedule (0013).
- Browser storage holds only the device key and one onboarding flag: no message
  text and no unfinished card answers.
- The site is `noindex`. Secrets are placeholders in `.env.example` only.

### Still to do before real patients

- A separate production Supabase project and environment separation.
- Audit of staff **reads** of clinical records (writes and identity changes
  are audited today).
- Private file storage with scanning and expiry for uploaded prescriptions.
- Rate limiting and lockout on sign-in; session revocation tooling.
- Encrypted backups and an incident response plan.
- An Ontario-first privacy and professional review (PHIPA).
