# End-to-end tests

Playwright suite covering the flows that unit and component tests cannot reach
(#692). Run it with:

```bash
npx playwright install --with-deps chromium   # first time only
npm run test:e2e
```

The config starts `next dev` on port 3100 automatically
(`E2E_PORT` to change it). Set `E2E_ADMIN_PASSWORD` to override the throwaway
admin password used by the login tests.

## What runs in CI

The suite runs in **demo mode** — no `NEXT_PUBLIC_SUPABASE_URL`, no
`TMDB_API_KEY`. That keeps it hermetic (no database, no seeded fixtures, no
external network) while still exercising real server components, server actions
and client navigation, so it needs no secrets and works on forks.

Covered:

- home, timeline, watch-order and hero detail pages render
- search filters as the query changes (including the debounce, #542)
- the admin login screen is shown to unauthenticated visitors
- a wrong password is rejected with a generic message
- the correct password still fails closed without a session store

## What needs a database

Admin sessions live in the `admin_sessions` table (#223), so a login can only
succeed against a real Supabase. Seeding, hero CRUD, real 404s for unknown
slugs, and locked-hero visibility therefore cannot be exercised in demo mode.

To run those locally, point the app at a seeded project and drop the demo-mode
env overrides in `playwright.config.ts`:

```bash
NEXT_PUBLIC_SUPABASE_URL=... \
NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
SUPABASE_SERVICE_ROLE_KEY=... \
ADMIN_PASSWORD=... \
npm run test:e2e
```

Adding that as a CI job needs a seeded Supabase reachable from the runner (or a
preview deployment); it is intentionally not wired up here.
