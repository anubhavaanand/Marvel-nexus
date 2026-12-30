import { expect, test } from '@playwright/test'

// #692: end-to-end coverage of the critical user flows.
//
// These run against the app in demo mode (no Supabase credentials), which
// exercises the real server components, server actions and client navigation
// without a database, seeded fixtures or network access.
//
// Demo mode is deliberately fail-closed: getHeroVisibility() cannot tell a
// missing slug from a locked one, so it reports locked for both. The assertion
// below encodes that documented behaviour rather than a 404 — see the comment
// on the not-found test.

const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'e2e-test-password'

test.describe('public pages', () => {
  test('home page renders hero cards linking to detail pages', async ({ page }) => {
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // HeroCard renders an <a> per hero; the href is the stable contract.
    await expect(page.locator('a[href^="/hero/"]').first()).toBeVisible()
  })

  test('timeline page lists seeded movies', async ({ page }) => {
    await page.goto('/timeline')

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText(/Iron Man/i).first()).toBeVisible()
  })

  test('watch order page renders', async ({ page }) => {
    await page.goto('/watch-order')

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('a seeded hero detail page renders', async ({ page }) => {
    await page.goto('/hero/iron-man')

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('an unknown hero slug fails closed to Restricted Access', async ({ page }) => {
    // Demo mode cannot distinguish "missing" from "locked", so it hides both.
    // Against a real Supabase this route 404s instead; that path needs the
    // database-backed project (see e2e/README.md).
    await page.goto('/hero/does-not-exist-xyz')

    await expect(page.getByText(/Restricted Access/i)).toBeVisible()
    await expect(page.getByText(/classified Level 10/i)).toBeVisible()
  })
})

test.describe('search', () => {
  test('filters the hero list as the query changes', async ({ page }) => {
    await page.goto('/search')

    const input = page.getByLabel('Search heroes, actors, powers, or worlds')
    await expect(input).toBeVisible()

    await input.fill('iron man')
    // The input is debounced (#542); wait for the filtered result.
    await expect(page.getByText(/Iron Man/i).first()).toBeVisible()

    await input.fill('zzz-no-match-zzz')
    await expect(page.getByText(/Iron Man/i)).toHaveCount(0)
  })
})

test.describe('admin access', () => {
  test('unauthenticated visit shows the login screen, not the panel', async ({ page }) => {
    await page.goto('/admin')

    await expect(page.getByRole('heading', { name: /admin access/i })).toBeVisible()
    await expect(page.getByText(/authenticated session/i)).toHaveCount(0)
  })

  test('a wrong password is rejected with a generic message', async ({ page }) => {
    await page.goto('/admin')

    await page.locator('#admin-password').fill('definitely-not-the-password')
    await page.getByRole('button', { name: /access admin/i }).click()

    // The action returns a fixed 'Login failed' — no hint about the credential.
    await expect(page.getByText(/^Login failed$/)).toBeVisible()
  })

  // Sessions are stored in the admin_sessions table (#223), so a login can
  // only succeed against a real Supabase. In demo mode the correct password
  // must still fail closed rather than issue a session — pin that, because a
  // regression here would mean handing out sessions without durable revocation.
  test('the correct password still fails closed without a session store', async ({ page }) => {
    await page.goto('/admin')
    await page.locator('#admin-password').fill(ADMIN_PASSWORD)
    await page.getByRole('button', { name: /access admin/i }).click()

    await expect(page.getByText(/^Login failed$/)).toBeVisible()
    await expect(page.getByText(/authenticated session/i)).toHaveCount(0)
  })
})
