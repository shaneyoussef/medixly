# The website

_Last updated: 2026-12-16._

The public website is a static page, `public/landing/index.html`, with its
stylesheet (`style.css`), script (`app.js`) and pictures, fonts and hold
music in `assets/`. It is served at `/` by a rewrite in `next.config.ts`
(and the same rule in `netlify.toml`). It is plain HTML, CSS and JavaScript
with no build step. Every file path in the page starts with `/landing/`,
because the page itself is shown at `/`.

## What it does

| Section | Headline |
|---|---|
| Opening | Still on hold for a refill? (a message box and a ringing phone) |
| Sample chat | A refill in a message. (a phone with sample conversations) |
| Services | What can we help with? |
| How it works | From your phone to your pharmacist. |
| Why Medixly | Three reasons, with a floating capsule and stack |
| FAQ | Questions, answered. |
| Closing | Hang up. Say hello. |
| Feedback | We listen. (its own section) |
| Promise | Our promise (its own section) |
| Footer | Links, the big Medixly wordmark and the small print |

The phone in the sample chat shows the patient app as a demo: its top bar,
the + button and menu open the app's service list, sample replies play a
conversation, and anything typed gets a demo answer. The phone and the
message box at the top are demos only: nothing typed there is sent anywhere.
The sample conversations and the menu's service names are the `examples`
list near the top of `app.js`.

## Links into the rest of Medixly

| Link | Goes to |
|---|---|
| "Open chat" (top right), "Message a pharmacist" (closing) | `/chat`, the patient app |
| "Pharmacy staff" (bottom of the page) | `/staff`, the pharmacist dashboard |
| Feedback form | `POST /api/feedback`, stored in `site_feedback` with the optional reply email (migration 0021) |

## Editing

- **Change wording:** edit the text in `index.html`. The sample
  conversations are the `examples` list near the top of `app.js`.
- **Change a picture:** replace the matching `.webp` in `assets/`, keeping
  the same size.
- **Check it:** `npm run dev`, then open <http://localhost:3000/> on a
  desktop and in a phone-sized window.

Anything placed in `public/` is publicly downloadable from the site, so never
put notes, keys or drafts there.
