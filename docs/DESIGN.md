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

The apps keep the look they were given on 2026-12-16: a cool paper-white
ground, soft white cards with a hairline, and headlines whose second line may
be italic. They share the website's ink and gold through `tokens.css`.
Components use the Tailwind names mapped in the `@theme` block of
`globals.css` (`bg-background`, `text-foreground`, `bg-brand`, `border-line`…),
**never raw hex values**. The website's own colours are there too, as `ink`,
`sky`, `mist`, `gold` and `cream` (`bg-mist text-ink`). They don't change in
dark mode, so always put ink text on the light ones.

## Tokens

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--background` | `#F8F9F9` paper | `#0B1428` navy night | Page |
| `--surface` | `#FFFFFF` | `#131F3A` | Cards, inputs |
| `--foreground` | `#101C35` ink | `#FAF7EF` cream | Text |
| `--foreground-muted` | `#49556B` | `#B9C1D0` | Secondary text (≥ 4.5:1) |
| `--brand` | `#101C35` navy | `#FFBF32` gold | Primary buttons (pill) |
| `--brand-ink` / `--accent` | `#233655` | `#FFD16C` | Links, numbers, small labels |
| `--highlight` | `#FFBF32` gold | same | Label pills, marker, badges |
| `--bubble` / `--bubble-text` | `#101C35` / white | cream / navy | The patient's own messages |
| `--focus` | `#207ACE` | `#6FB4F0` | Focus ring |
| `--collage-*` | soft blue-greys and pale golds | darker versions | Decoration only |

Light and dark follow the device setting. Dark mode is the website's footer:
navy ground, cream text, gold actions.

## Type

| Role | Font | Class |
|---|---|---|
| Headlines | Fraunces 400, tight; `<em>` inside turns italic | `display` |
| Wordmark | Fraunces 700 with a gold full stop | `Logo` component |
| Labels ("Your pharmacy", "Choose a service") | DM Sans 700 on a gold pill | `eyebrow` |
| Everything else | DM Sans 400 / 700 | default |
| Codes and times | DM Mono | `font-mono` |

The font files are the website's own, bundled in `src/app/fonts/` and loaded
with `next/font/local` in `src/app/layout.tsx` (SIL Open Font Licence; the
licences sit next to the files).

## Building blocks

| Class | What it gives you | Where |
|---|---|---|
| `card` | White sheet, hairline, soft shadow | Service cards, request details |
| `glass` / `glass-clear` | Frosted white surface with a thin outline, like the website's top bar | Sheets, menus, composer, header buttons |
| `glass-chip` | Thin-outlined pill on the header strip | Header controls |
| `user-bubble` | Solid navy bubble, white text | Patient's messages |
| `eyebrow` | Gold pill label | Section and card titles |
| `marker` | Gold stroke under a word | Emphasis in headlines |
| `collage` | Container for decorative soft circles (`<span>`s) | Home screen, menu |
| `press` | Press-in animation for filled buttons | Primary actions |

Shapes: every button is a pill (`rounded-full`), 52–54px tall for main
actions; cards use `rounded-[26px]` or `var(--radius-card)`.

## Rules

- **One navy primary action per screen** (`bg-brand text-brand-contrast`).
- **Decoration never sits behind body text.** Collage circles are
  `aria-hidden`, placed beside or below copy, and disappear when the person
  asks for more contrast or forced colours.
- **Contrast:** body text ≥ 4.5:1, large text ≥ 3:1. Colours that carry
  meaning also differ in lightness, and meaning always comes with an icon or
  words, never colour alone.
- **Touch targets** ≥ 44px. Every control is a real `<button>` or `<a>`.
- **Motion** respects `prefers-reduced-motion`.
- **Forms and clinical content** sit on solid `card` surfaces.

## History

Until 2026-12-16 the apps used the "Collage" look (warm paper, Playfair
Display, black pills, website blue). They were moved into this project and
restyled to the new website on 2026-12-16.
