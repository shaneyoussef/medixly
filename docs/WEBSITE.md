# The website

_Last updated: 2026-12-25._

The public website is a static page, `public/landing/index.html`, with its
stylesheet (`style.css`), script (`app.js`), pictures and fonts in `assets/`.
Its colours and shared pieces come from the design system (`tokens.css` and
`system.css`); see [`DESIGN.md`](DESIGN.md).
It is served at `/` by a rewrite in `next.config.ts` (and the same rule in
`netlify.toml`). It is plain HTML, CSS and JavaScript with no build step.
Every file path in the page starts with `/landing/`, because the page itself
is shown at `/`.

## What it does

| Section | Headline |
|---|---|
| Opening | No waiting. No hold music. Just message your pharmacist. (the app's message box, on baby blue with a glossy yellow phone) |
| How it works | It starts with one message. (the phone's cord links three steps) |
| Services | What do you need today? (open one, tap its bubble, it starts in the app) |
| Why Medixly | A real pharmacy. / Private by design. / No bots. Ever. |
| Promise | Our promise |
| FAQ | Good questions |
| Feedback | We listen |
| Closing | Go on, say hello. |
| Footer | The big Medixly wordmark and links |

**No prices.** The website may not mention cost (owner's rule, 2026-12-25). A
test in `tests/e2e/website.spec.ts` fails if a word like "cost" or "free"
comes back.

## Links into the rest of Medixly

| Link | Goes to |
|---|---|
| "Open the app" (top, on every screen size) | `/chat` |
| "Sign in" (top and footer) | `/sign-in`, then the chat |
| The message box in the opening | `/chat`, with the typed message sent there |
| "+" in the message box | The services section |
| Service bubbles | `/chat?service=…`, which opens that service's card. "I have a question about a medication" is sent as a message instead |
| "Message a pharmacist" (closing) | `/chat`, the patient app |
| "Pharmacy staff" (footer) | `/staff`, the pharmacist dashboard |
| Feedback form | `POST /api/feedback`, stored in `site_feedback` with the optional reply email (migration 0021) |

### How a typed message reaches the chat

It may be about someone's health, so it never goes in the web address, where
it would stay in history and server logs. `app.js` leaves it in this browser
tab (`sessionStorage`); the chat reads it once, removes it and sends it as if
it had been typed there (`takeWebsiteMessage` in
`src/lib/chat/pendingSend.ts`). A visitor who isn't signed in signs in or
continues as a guest first, and then it is sent. After five minutes unread it
is dropped.

## Waiting for the owner

- **The pharmacy's address.** "123 Main Street" in the "A real pharmacy." card
  is a stand-in. Replace it before the page goes live.
- **A pharmacists page** with names, licence numbers and languages.

## Editing

- **Change wording:** edit the text in `index.html`. The services are the
  `<details>` blocks there.
- **Change a picture:** replace the matching `.webp` in `assets/`, keeping the
  same size. `hero.webp` (wide) and `hero-tall.webp` (phones) each run from
  the opening into the three steps, and the words are placed to fit them. Their
  shadows are tinted for the baby blue (`--sky`), so a new background colour
  needs new pictures.
- **Check it:** `npm run dev`, then open <http://localhost:3000/> on a
  desktop and in a phone-sized window. `tests/e2e/website.spec.ts` covers the
  message box, services, links and feedback form.

Earlier homepages are in the git history: "Hang up. Message your pharmacist.",
with its sample chats and app demo, at `42770d1`, and "Still on hold for a
refill?" at `a478773`.

Anything placed in `public/` is publicly downloadable from the site, so never
put notes, keys or drafts there.
