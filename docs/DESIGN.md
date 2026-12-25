# Design system — Medixly (new website look)

_Last updated: 2026-12-25._

The patient app, the pharmacist dashboard and the website share one look,
taken from the website as it was on 2026-12-16: a cool
paper-white ground, Fraunces headlines with an italic second line, DM Sans
for reading, deep navy ink, and gold as the one warm accent. Cards are soft
white sheets with a hairline and a gentle shadow. Soft blue-grey and pale
gold circles are decoration, used only on big moments (the home screen and
menu).

The homepage was redesigned on 2026-12-23 (baby blue opening, glossy yellow
phone, no italics) and reorganised on 2026-12-25 around the app's own message
box; see [`WEBSITE.md`](WEBSITE.md). It keeps the same fonts,
navy ink and gold, so the apps still match it. Its baby blue is not an app
token.

**Single source of truth:** `src/app/globals.css`. Every colour, font and
surface is a CSS variable there. Components use the Tailwind names mapped in
its `@theme` block (`bg-background`, `text-foreground`, `bg-brand`,
`border-line`…), **never raw hex values**. Change a token once and the whole
app follows.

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
