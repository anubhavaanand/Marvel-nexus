import { beforeEach, describe, expect, it, vi } from 'vitest'

// #661: every session validation used to issue its own query against
// admin_password_epoch. The epoch is now cached for a short window, so a burst
// of validations must not produce a burst of queries.

const epochQueries: string[] = []
let sessionRow: { token_hash: string; expires_at: string; password_epoch: number } | null = null

function epochTable() {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          epochQueries.push('admin_password_epoch')
          return { data: { epoch: 1 }, error: null }
        },
      }),
    }),
    update: () => ({
      eq: () => ({
        select: () => ({
          maybeSingle: async () => ({ data: { epoch: 2 }, error: null }),
        }),
      }),
    }),
  }
}

function sessionsTable() {
  return {
    select: () => ({
      limit: async () => ({ error: null }),
      eq: () => ({
        maybeSingle: async () => ({ data: sessionRow, error: null }),
      }),
    }),
    delete: () => ({
      eq: async () => ({}),
      lt: async () => ({}),
      neq: async () => ({}),
    }),
    insert: async () => ({ error: null }),
    update: () => ({ eq: async () => ({ error: null }) }),
  }
}

vi.mock('./service-supabase', () => ({
  getServiceSupabase: () => ({
    from: (table: string) => (table === 'admin_password_epoch' ? epochTable() : sessionsTable()),
  }),
}))

import { validateSessionToken, __resetDbModeForTest, rotatePasswordEpoch } from './admin-sessions'

beforeEach(() => {
  epochQueries.length = 0
  __resetDbModeForTest()
  sessionRow = {
    token_hash: 'abc',
    expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    password_epoch: 1,
  }
})

describe('password epoch caching (#661)', () => {
  it('queries admin_password_epoch once across repeated validations', async () => {
    await validateSessionToken('token')
    await validateSessionToken('token')
    await validateSessionToken('token')

    expect(epochQueries.length).toBeLessThanOrEqual(1)
  })

  it('invalidates the session as soon as this process rotates the epoch', async () => {
    // The session row carries password_epoch 1.
    await expect(validateSessionToken('token')).resolves.toBe(true)

    await rotatePasswordEpoch()

    // Rotation bumps the in-memory epoch to 2 and refreshes the cache stamp, so
    // the next validation sees the mismatch without waiting for the TTL.
    await expect(validateSessionToken('token')).resolves.toBe(false)
  })
})
