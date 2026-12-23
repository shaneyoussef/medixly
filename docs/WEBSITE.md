# The website

_Last updated: 2026-12-23._

The public website is a static page, `public/landing/index.html`, with its
stylesheet (`style.css`), script (`app.js`), pictures and fonts in `assets/`.
It is served at `/` by a rewrite in `next.config.ts` (and the same rule in
`netlify.toml`). It is plain HTML, CSS and JavaScript with no build step.
Every file path in the page starts with `/landing/`, because the page itself
is shown at `/`.

## What it does

| Section | Headline |
|---|---|
| Opening | Hang up. Message your pharmacist. (baby blue, a glossy yellow phone) |
| How it works | Ask now. Read the answer when it suits you. (the phone's cord links three steps) |
| Services | What do you need today? (tap a service, see a sample chat) |
| Why Medixly | Real, licensed pharmacists. / Private by design. / Know the cost first. |
| Promise | Our promise |
| FAQ | Good questions |
| Feedback | We listen |
| Closing | Go on, say hello. |
| Footer | The big Medixly wordmark and links |

"Try the app demo" (under the services) opens the patient app as a demo: its
service list, sample replies, and a message field that gives a demo answer.
On a phone it fills the screen; on anything bigger it sits in a phone frame.
The sample chats and the demo never send anything.

## Links into the rest of Medixly

| Link | Goes to |
|---|---|
| "Message a pharmacist" (opening and closing) | `/chat`, the patient app |
| "Pharmacy staff" (footer) | `/staff`, the pharmacist dashboard |
| Feedback form | `POST /api/feedback`, stored in `site_feedback` with the optional reply email (migration 0021) |

## Waiting for the owner

The "Real, licensed pharmacists" card is meant to name the pharmacist and
their licence number. The line is left out until those are given, so a blank
can never go live. Add it as a last `<p>` in that card.

## Editing

- **Change wording:** edit the text in `index.html`. The service chats are
  there too (`data-sample`, and each reply's `data-answer`). The app demo's
  conversations are the `examples` list in `app.js`.
- **Change a picture:** replace the matching `.webp` in `assets/`, keeping the
  same size. `hero.webp` (wide) and `hero-tall.webp` (phones) each run from
  the opening into the three steps, and the words are placed to fit them. Their
  shadows are tinted for the baby blue (`--sky`), so a new background colour
  needs new pictures.
- **Check it:** `npm run dev`, then open <http://localhost:3000/> on a
  desktop and in a phone-sized window. `tests/e2e/website.spec.ts` covers the
  links, sample chats, demo and feedback form.

The earlier homepage ("Still on hold for a refill?") is in the git history at
commit `a478773`.

Anything placed in `public/` is publicly downloadable from the site, so never
put notes, keys or drafts there.
