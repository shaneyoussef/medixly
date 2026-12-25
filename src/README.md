# `src/` — application code

Everything that runs as the patient app and the pharmacist dashboard. (The
website is a static page in `public/landing/`; see
[`../docs/WEBSITE.md`](../docs/WEBSITE.md).)

```
src/
├── app/          Routes. A folder is a URL; page.tsx renders it
├── components/   React components, grouped by who sees them
├── lib/          Logic with no UI. Testable without a browser
└── proxy.ts      Runs on every request: refreshes the sign-in session
```

The rule of thumb: **`app/` decides what page you are on, `components/` draws
it, `lib/` knows the rules.** A component should not contain a business rule
that a test would want to check; that rule belongs in `lib/`.

## `app/` — routes

| Folder | URL | What it is |
|---|---|---|
| `chat/` | `/chat` | Patient app home: the conversation (`ChatShell`) |
| `sign-in/` | `/sign-in`, `/sign-in/code`, `/sign-in/complete` | Passwordless sign-in and profile completion |
| `auth/callback/` | `/auth/callback` | Landing point for Google and email links |
| `profile/`, `activity/`, `account/` | same | The patient's details, request history and account (incl. guest → full account upgrade) |
| `vaccines/` | `/vaccines` | Entry points that open the vaccine card in chat |
| `privacy/` | `/privacy` | Privacy notice |
| `staff/(access)/` | `/staff/verify`, `/staff/security` | Second-factor gates in front of the dashboard |
| `staff/(dashboard)/` | `/staff`, `/staff/inbox`, … | The pharmacist dashboard |
| `api/` | `/api/*` | Server endpoints: `feedback`, `shop/products`, `video/ice`, `vaccine-calendar/[token]` |
| `globals.css` | — | The apps' part of the design system. See [`../docs/DESIGN.md`](../docs/DESIGN.md) |
| `layout.tsx` | — | Root HTML: fonts, metadata, viewport |
| `manifest.ts` | `/manifest.webmanifest` | Makes the app installable (PWA) |

Folders in parentheses, like `(dashboard)`, are Next.js route groups: they
share a layout without adding to the URL.

## `components/` — what people see

| Folder | Contents |
|---|---|
| `chat/` | The patient app: `ChatShell` (wires everything), `ChatHeader`, `Timeline` (the conversation), `Composer` (+ button and message field), `ServiceMenu`, `AppMenu` (side menu), sheets and dialogs |
| `chat/cards/` | One card per service (`RefillCards`, `TransferCards`, `VaccineCards`, `MinorAilmentCard`, `ShopCards`, `VideoCallCard`, …) plus the shared frame `ServiceCardFrame` |
| `staff/` | The dashboard: navigation, request rows, status changes (`TransitionForm`), sealed details, encrypted inbox, second-factor setup, recovery code, retention settings |
| `vaccine/` | The pharmacist's vaccine board |
| `video/` | The call screen used by both sides |
| `auth/` | Sign-in steps and fields |
| `requests/` | The patient's request history list |
| `ui/` | Shared building blocks: `Icon`, `Logo`, `Sheet` (accessible modal), `PlaceholderPage` |

## `lib/` — the rules

| Folder | Responsibility |
|---|---|
| `services/registry.ts` | The list of services and their stable IDs. **IDs are stored in the database: never rename one** |
| `requests/` | The request lifecycle (`status.ts`, the single state machine), submitting, loading history, status wording |
| `chat/` | Chat state (`state.ts`, a pure reducer), each service's form logic (`refill.ts`, `transfer.ts`, …), and how sealed messages travel (`secureTransport.ts`; `demoBus.ts` when no database is connected) |
| `crypto/` | End-to-end encryption (`e2e.ts`), the device key store (`keyStore.ts`), recovery-code backup (`keyBackup.ts`) |
| `auth/` | Sign-in server actions, input validation, `getViewer()` (the one place the server asks "who is this?") |
| `staff/` | Dashboard access and roles, second-factor gate, the queue, filters, retention, server actions |
| `vaccine/` | Booking engine, catalogue, staff board, calendar export |
| `video/` | WebRTC call setup and signalling |
| `shop/` | The Shopify shelf and in-browser product matching |
| `profile/` | Delivery details |
| `feedback/` | Validation for website feedback |
| `supabase/` | Database clients: `client.ts` (browser), `server.ts` (per request, as the signed-in user), `admin.ts` (secret key, audit log only), `config.ts` |
| `audit/` | Writing to the audit log |
| `i18n/strings.ts` | **Every word a patient sees.** Change copy here, not in components |
| `fixtures/` | Synthetic data for development only |
| `pwa/`, `ui/` | Install prompt, online status, onboarding flag |

## Conventions

- **TypeScript strict.** No `any` without a comment explaining why.
- **Imports** use the `@/` alias for `src/` (`import { SERVICES } from "@/lib/services/registry"`).
- **Copy** lives in `lib/i18n/strings.ts`. Components do not hard-code patient-facing text.
- **Colours and fonts** come from design tokens (`bg-background`, `text-foreground`, `display`, `eyebrow`). No raw hex in components.
- **Server-side checks are the real checks.** Anything the browser sends is re-validated on the server (Zod) and again by the database (Row Level Security, `security definer` functions). Hiding a button is never the protection.
- **Comments explain why**, not what. Each module starts with a short note on its purpose and any rule it guards; keep that note true when you change the code.
- **Accessibility:** real `<button>` and `<a>` elements, visible focus, 44px touch targets, `aria-hidden` on decoration.
- **Honesty:** if something is not connected or not built, the screen says so. Never simulate a successful sign-in or submission.
