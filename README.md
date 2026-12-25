# Medixly

Medixly is a pharmacy service in one conversation. A patient opens the app,
picks a service (a refill, a vaccine, a minor ailment…), fills in a short card
and sends it to their pharmacy. The pharmacist works the request from a
dashboard and replies in the same thread.

One codebase serves three surfaces from one address:

| Surface | Path | Who it is for | Where the code lives |
|---|---|---|---|
| **Website** | `/` | Anyone. "Just message your pharmacist.": explains Medixly and links into the apps | `public/landing/` (a static page) |
| **Patient app** | `/chat` and the pages it opens | Patients, on their phone (installable PWA) | `src/app/chat`, `src/components/chat` |
| **Pharmacist dashboard** | `/staff` | Pharmacy staff, at the counter | `src/app/staff`, `src/components/staff` |

Earlier test deployment (version one, before the move): <https://medixly-version-one.netlify.app>. This project needs its own Netlify site connected to it.

> **Test system.** Medixly runs against a development database (`medixly-dev`)
> holding synthetic data only. It must not be used with real patient
> information until the privacy and security work in
> [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#security-model) is complete.
> Using these technologies does not, by itself, make a service PHIPA, PIPEDA or
> HIPAA compliant.

---

## How it fits together

```mermaid
flowchart LR
    W["Website<br/>/ (static page)"] -- "a typed message,<br/>or a service" --> P["Patient app<br/>/chat"]
    W -- "Pharmacy staff" --> D["Pharmacist dashboard<br/>/staff"]
    P -- "About Medixly" --> W

    P <-- "sealed messages,<br/>requests" --> DB[("Supabase<br/>Postgres + Auth")]
    D <-- "queue, status changes,<br/>sealed replies" --> DB
    W -- "anonymous feedback" --> API["/api/feedback"] --> DB
```

- **One Next.js app** (App Router) renders the patient app and the dashboard,
  and serves the website as a static file at `/` (see `next.config.ts`).
- **Supabase** provides sign-in and the Postgres database. Every table denies
  access by default; Row Level Security policies open exactly what each person
  may see.
- **Chat text and request details are end-to-end encrypted.** They are sealed
  in the browser, and the database only ever stores ciphertext.
- **Netlify** builds and hosts the site from the `main` branch.

The longer explanation, with data flows and the security model, is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open:

- <http://localhost:3000/> for the website
- <http://localhost:3000/chat> for the patient app (use a phone-sized window)
- <http://localhost:3000/staff> for the pharmacist dashboard (a labelled demo
  with invented patients when no database is connected)

Without a database the app still runs. It says plainly that sign-in is not
connected and never pretends a request was sent. In that mode, two tabs in the
same browser can exchange sealed chat messages with each other, so the
encrypted chat can be tried locally.

### Connecting the test database

Copy `.env.example` to `.env.local` and fill in the values from
**Supabase → medixly-dev → Project Settings → API**:

| Variable | Required | What it is |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | The project's address |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Safe in the browser: it identifies the project, it does not grant access |
| `SUPABASE_SECRET_KEY` | In any deployed environment | Server-only. Used for one thing: writing the audit log |
| `NEXT_PUBLIC_APP_URL` | No | Public origin for sign-in redirects |
| `SHOPIFY_*` | No | The over-the-counter shelf in chat |

Never commit `.env.local`. The same variables are set in Netlify for the
deployed site.

---

## Commands

| Purpose | Command |
|---|---|
| Run locally | `npm run dev` |
| Type check | `npm run typecheck` |
| Lint | `npm run lint` |
| Unit, component and database tests | `npm test` |
| Browser tests (phone and desktop) | `npm run test:e2e` |
| Everything except browser tests | `npm run check` |
| Production build | `npm run build` |

`npm test` includes the database tests. They apply every migration to an
in-process PostgreSQL ([PGlite](https://pglite.dev)) and check the access
rules, so no database server is needed. See [`tests/README.md`](tests/README.md).

---

## Project map

```
.
├── public/
│   └── landing/            The website: one static page, its script, styles and assets
├── src/
│   ├── app/                Routes (Next.js App Router): one folder per URL
│   │   ├── chat/           Patient app home
│   │   ├── staff/          Pharmacist dashboard
│   │   ├── sign-in/ …      Sign-in, account, profile, privacy, vaccines
│   │   ├── api/            Server endpoints (feedback, shop, video, calendar)
│   │   ├── globals.css     The design system: every colour, font and surface
│   │   └── layout.tsx      Root layout: fonts, metadata, viewport
│   ├── components/         React components, grouped by surface
│   ├── lib/                Logic with no UI: services, requests, crypto, data
│   └── proxy.ts            Runs on every request: refreshes the sign-in session
├── supabase/migrations/    The database, built up step by step (0001 → 0021)
├── tests/                  Unit, database and browser tests
└── docs/                   Architecture, design, decisions and status
```

Each top-level code folder has its own guide:

- [`src/README.md`](src/README.md): where each feature lives, and the code conventions
- [`supabase/README.md`](supabase/README.md): the database, migration by migration, and how to apply changes
- [`tests/README.md`](tests/README.md): what each kind of test covers and how to run it
- [`docs/WEBSITE.md`](docs/WEBSITE.md): how the website page works and how to edit it

---

## Services

The patient picks one of these from the **+** button. Identifiers are stored
in the database and must never be renamed (`src/lib/services/registry.ts`).

| Service | ID | State |
|---|---|---|
| Refill prescription | `REFILL` | Built |
| Upload a prescription | `NEW_PRESCRIPTION` | Built |
| Transfer prescription | `TRANSFER` | Built |
| Book a vaccine | `VACCINE` | Built |
| Minor ailment | `MINOR_AILMENT` | Built |
| Video consultation | `VIDEO_CALL` | Built |
| Over-the-counter shop | `SHOP` | Built (needs Shopify keys) |
| Medication question | `NEW_MEDICATION` | Placeholder |
| Ask a pharmacist | `ASK_PHARMACIST` | Placeholder |
| Coverage and co-payment | `COPAY` | Placeholder |
| Unused medication | `MEDICATION_PICKUP` | Placeholder |

A placeholder opens a clearly labelled "not built yet" card, so the app can
never look like it accepted a clinical request it cannot handle.

---

## Deploying

### Cloudflare test site

Cloudflare Workers hosts the test site, built with
[OpenNext](https://opennext.js.org/cloudflare). Settings are in
`wrangler.jsonc`, and `cloudflare/worker.ts` serves the website at `/`, adds
its "Test version" strip and keeps the site out of search engines.

| Step | Command |
|---|---|
| Build | `npm run build:cloudflare` |
| Try the build locally | `npm run preview:cloudflare` |
| Publish | `npm run deploy:cloudflare` |

The build reads the test database's public settings from
`cloudflare/test-site.env`. `SUPABASE_SECRET_KEY` is not set yet, so the audit
log is not written; add it as a secret on the Worker, never in the file.

Cloudflare builds and publishes the site from GitHub on each push to its
chosen branch.

### Netlify

Netlify builds `main` with `npm run build` (see `netlify.toml`). Merging a pull
request into `main` publishes it. Database changes are **not** applied by the
deploy: add a migration under `supabase/migrations/` and apply it to the
database as described in [`supabase/README.md`](supabase/README.md).

---

## Documents

| Document | Read it to learn |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How the system is built, how data flows, and the security model |
| [`docs/DESIGN.md`](docs/DESIGN.md) | The visual design system and how to use it in code. To see it, open [`design-system/index.html`](design-system/index.html) in a browser |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Product and clinical decisions the owner has made, and open questions |
| [`docs/STATUS.md`](docs/STATUS.md) | Where the build is now, and the history of how it got here |
