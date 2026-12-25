# Design system — Medixly

_Last updated: 2026-12-25._

The look comes from the new website: Fraunces headlines, DM Sans for reading,
deep navy ink, baby blue for large calm areas, and gold for the one thing to
notice. **To see every colour, size and piece, open
[`design-system/index.html`](../design-system/index.html) in a browser.** It
uses the website's own files, so it always shows the real thing. It is outside
`public/`, so it is never on the live website.

| File | What it holds |
|---|---|
| `public/landing/tokens.css` | Every website colour, type size, shape and shadow, named once |
| `public/landing/system.css` | The shared pieces: buttons, message box, cards, forms, rows that open |
| `public/landing/style.css` | Only the homepage's own layout |
| `src/app/globals.css` | Imports the tokens and sets what each does in the patient app and dashboard, light and dark |

**Change a value in `tokens.css` and it changes everywhere it is used.** Never
write a raw colour in a stylesheet or component; add a token first.
`tests/unit/design-system.test.ts` fails if the website's stylesheets hold a
raw colour, or if the sample page misses a colour or type size.

# The website

## A new website page

1. Load `tokens.css`, then `system.css`, then the page's own stylesheet.
2. Put the content inside `<div class="page">`; type sizes follow its width.
3. Build each section from a full-width band with a `wrap` inside.

## Colours

| Token | Value | Used for | Text on it |
|---|---|---|---|
| `--ink` | `#101C35` | Words, main buttons, dark sections | White; `--on-navy` for smaller text (12:1) |
| `--gold` | `#FFBF32` | The one thing to notice: buttons on ink, one card, the promise | Ink (10:1) |
| `--sky` | `#A9CFF7` | The opening only; its pictures' shadows are tinted for it | Ink (10:1) |
| `--mist` | `#D3E7FB` | Calm cards, the feedback form | Ink; `--ink-mist` for smaller text (9.8:1) |
| `--cream` | `#FAF1DC` | Under photos | Ink; `--ink-soft` for smaller text (9.3:1) |
| `--white` | `#FFFFFF` | Most of the page | Ink; `--ink-soft` for smaller text (10:1) |

Gold and white are never text colours on a light ground (1.6:1). The
wordmark's full stop is the only gold on light, and it is decoration.

## Type

Headlines are Fraunces 400, set tight, with no italics. Only the opening line,
the closing line and the wordmark are 700.

| Token | Used for |
|---|---|
| `--type-closing` | The closing line |
| `--type-section` | Section titles (`title`) |
| `--type-statement` | One big sentence (`statement`) |
| `--type-card`, `--type-row`, `--type-question` | Card titles, service names, questions |
| `--type-lead` | Introductions (`lead`) and buttons |
| `--type-body`, `--type-small`, `--type-note` | Reading, menus, notes. 16px is the smallest size |

The opening and the three steps set their own sizes in `style.css`, because
their words must line up with the picture behind them.

## Pieces

| Class | What it is |
|---|---|
| `wrap`, `split`, `split narrow` | Page margins; two columns that stack below 1000px |
| `navy` | A dark section: ink ground, light text, white focus ring |
| `title`, `lead`, `statement`, `tag`, `wordmark` | Section title, introduction, big sentence, ink label, logo |
| `go`, `go gold` | Main button: ink on light, gold on ink |
| `say` | A bubble in the patient's words that starts a service |
| `ask` | The app's message box |
| `card` + `mist`, `gold` or `photo` | One idea: title, sentence, picture |
| `details` with `answer` | Questions that open |
| `form`, `send` | Labelled fields, and the row with the send button |

## Website rules

- One main button in each section, and one gold statement on a page.
- Pictures are glossy, rounded objects in gold, white and ink with a little
  blue, one for each idea, softly lit from above.
- No cost wording (owner's rule; see [`WEBSITE.md`](WEBSITE.md)).
- Touch targets are at least 44px, and motion stops for people who ask for
  less of it.
- Sections have `--band` (110px) above and below, `--band-phone` (72px) on
  phones.

# The patient app and dashboard

The apps wear the website's look: the sky opening, mist cards on white, ink
buttons, gold for the one thing to notice, and Fraunces titles. Components use
the names mapped in `src/app/globals.css` (`bg-background`, `bg-panel`,
`text-foreground-soft`, `border-line`…), **never raw colours**. Those names
change with light and dark. The website's own names (`bg-gold`, `text-ink`) do
not change, so always put ink text on the light ones.

## Where each colour goes

| Name | Light | Dark | Used for |
|---|---|---|---|
| `opening` | Sky | Ink | The home screen, before the first message |
| `background` | White | Ink | Every other screen |
| `panel` | Mist | Ink panel | Cards, the pharmacy's messages, sign-in |
| `surface` | White | Ink | Fields and choices on a card |
| `brand` | Ink | Gold | The main button, the chosen answer |
| `bubble` | Gold | Gold | The patient's own messages |
| `highlight` | Gold | Gold | Late requests, counts |

Dark follows the device setting and is the website's dark section. Add the
class `navy` with `bg-background` to make one part always dark, such as a
full-screen menu or the dashboard's sidebar.

## Type

| Class | Used for |
|---|---|
| `display text-opening font-bold` | The home screen's headline, and nothing else |
| `display text-title` | A page's title |
| `display text-heading` | The question on a service card, a dashboard section |
| `display text-subhead` | The title of a smaller card |
| `text-base`, `text-sm`, `text-xs` | Reading (17px), details (16px), notes (14px, the smallest) |

The wordmark is the `Logo` component. Codes and times use `font-mono`. The font
files are bundled in `src/app/fonts/` (SIL Open Font Licence, next to them).

## Building blocks

| Class | What it gives you |
|---|---|
| `card` | A calm mist card, 28px corners, no border or shadow |
| `rows` | A list on the page itself, with a thin line between items |
| `note` | A cream strip for something to know before going on |
| `btn`, `btn-quiet`, add `btn-small` | Main button, second button, dashboard size |
| `option` | One of a list of choices, with a line of detail |
| `field` | A white box with an ink outline, for anything typed or picked |
| `eyebrow` | An ink label pill (gold on ink) |
| `bubble-patient`, `bubble-pharmacy` | The two sides of a conversation |
| `floating`, `chip` | What sits above the page: message box, pop-ups, round buttons |

## App rules

- One main button at a time on a screen. A chosen answer is filled in the same
  colour, and carries `aria-pressed` or `aria-checked`.
- Colour never carries meaning alone: a late request also has an icon and the
  word "Late".
- Body text has a contrast of at least 4.5:1, and field outlines at least 3:1.
- Buttons and fields are at least 44px tall. Every control is a real
  `<button>` or `<a>`.
- Motion stops for people who ask for less of it.
- Pictures belong to the home screen only: `public/app/home.webp` on sky, the
  website's `say-hello.webp` on ink.
