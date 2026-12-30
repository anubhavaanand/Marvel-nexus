import { defineConfig, devices } from '@playwright/test'

// #692: end-to-end coverage for the flows unit tests cannot reach.
//
// The suite runs against the app in DEMO mode (no Supabase credentials), which
// is the same fallback every production view uses (#479). That keeps the tests
// hermetic — no database, no seeded fixtures, no network — while still
// exercising real server components, server actions and client navigation.
//
// ADMIN_PASSWORD is set here so the admin login flow is testable; the value is
// a throwaway for a local test server and is never used outside this process.

const PORT = Number(process.env.E2E_PORT ?? 3100)
const BASE_URL = `http://127.0.0.1:${PORT}`

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // External image hosts (TMDB, Supabase storage) are not reachable from a
    // hermetic test run; next/image still renders the element and falls back.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      // 'chromium' channel = the full Chromium build with its new headless
      // mode, so CI does not need the separate chrome-headless-shell download.
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --hostname 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD ?? 'e2e-test-password',
      // Demo mode: no Supabase/TMDB credentials on purpose.
      NEXT_PUBLIC_SUPABASE_URL: '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      TMDB_API_KEY: '',
    },
  },
})
