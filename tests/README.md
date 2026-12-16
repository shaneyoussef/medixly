# `tests/` — how Medixly is checked

Three kinds of test, from fastest to slowest:

| Folder | Runner | What it proves | Command |
|---|---|---|---|
| `unit/` | Vitest + Testing Library (jsdom) | Rules in `src/lib` and component behaviour: request lifecycle, form logic, encryption, sign-in validation, vaccine engine, queue ordering… | `npm test` |
| `db/` | Vitest + [PGlite](https://pglite.dev) (Postgres in-process) | The **real migration files** enforce the access rules: who can read and write what, which functions refuse bad input | `npm test` |
| `e2e/` | Playwright | Whole flows in a real browser: patient screens on a phone (Pixel 7), the dashboard on a desktop | `npm run test:e2e` |

`npm run check` runs the type check, lint and `npm test` together. Run it
before every pull request.

## Database tests

`db/harness.ts` boots an in-process Postgres, adds the small part of Supabase
the migrations rely on (the `auth` schema, `auth.uid()` and the `anon` /
`authenticated` / `service_role` roles), then applies every file listed in its
`MIGRATIONS` array. Nothing else is faked: the SQL under test is the SQL that
goes to Supabase.

**When you add a migration, add it to that list.** Otherwise the tests run
against an older schema than production.

## Browser tests

`playwright.config.ts` builds and serves the app on port 3100 **with the
database settings blanked**, so the tests check the honest "not connected"
behaviour and never touch a real database. Patient specs run on a phone
viewport; `staff.spec.ts` runs on a desktop.

In a Claude Code cloud session, point Playwright at the preinstalled browser:

```bash
PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e
```

## Writing tests

- Test behaviour a patient or pharmacist would notice, not implementation
  details.
- Put rules in `src/lib` so they can be tested without a browser.
- Use synthetic data only (`src/lib/fixtures/`). Never real names or numbers.
- Every new Row Level Security policy gets a test showing both who **can** and
  who **cannot** use it.
