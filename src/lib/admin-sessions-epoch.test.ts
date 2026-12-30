import { beforeEach, describe, expect, it, vi } from 'vitest'

// #683: the password-epoch logic decides whether an admin session is still
// valid. A regression here is a silent authentication bypass or a total admin
// lockout, so every branch needs a test:
//   - password changed        -> epoch rotates, old sessions stop validating
//   - first-ever observation  -> hash recorded, sessions survive
//   - DB read failure         -> fail closed (rotate + revoke, #660)
//   - legacy epoch-0 session  -> still valid
//
// The mock below models the two tables the logic touches.

const sessions = new Map<string, { expires_at: string; password_epoch: number }>()
let epochRow: { epoch: number; password_hash: string | null } = { epoch: 1, password_hash: null }
let failEpochRead = false

function sessionsTable() {
  return {
    select: () => ({
      limit: async () => ({ error: null }),
      eq: (col: string, val: string) => ({
        maybeSingle: async () => {
          if (col !== 'token_hash') return { data: null, error: null }
          const row = sessions.get(val)
          return row ? { data: row, error: null } : { data: null, error: null }
        },
      }),
    }),
    insert: async (row: { token_hash: string; password_epoch?: number }) => {
      sessions.set(row.token_hash, {
        expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        password_epoch: row.password_epoch ?? 0,
      })
      return { error: null }
    },
    delete: () => ({
      eq: async (_col: string, val: string) => {
        sessions.delete(val)
        return {}
      },
      lt: async () => ({}),
      neq: async () => {
        sessions.clear()
        return {}
      },
    }),
    update: () => ({ eq: async () => ({ error: null }) }),
  }
}

function epochTable() {
  return {
    select: (columns: string) => ({
      eq: () => ({
        maybeSingle: async () => {
          if (columns.includes('password_hash')) {
            if (failEpochRead) return { data: null, error: { message: 'transient error' } }
            return { data: { password_hash: epochRow.password_hash }, error: null }
          }
          return { data: { epoch: epochRow.epoch }, error: null }
        },
      }),
    }),
    update: (patch: { epoch?: number; password_hash?: string }) => ({
      eq: () => {
        if (patch.epoch !== undefined) epochRow.epoch = patch.epoch
        if (patch.password_hash !== undefined) epochRow.password_hash = patch.password_hash
        return {
          select: () => ({
            maybeSingle: async () => ({ data: { epoch: epochRow.epoch }, error: null }),
          }),
          then: (resolve: (v: unknown) => void) => resolve({ error: null }),
        }
      },
    }),
  }
}

vi.mock('./service-supabase', () => ({
  getServiceSupabase: () => ({
    from: (table: string) => (table === 'admin_password_epoch' ? epochTable() : sessionsTable()),
  }),
}))

import {
  createSessionToken,
  ensurePasswordEpochFresh,
  validateSessionToken,
  __resetDbModeForTest,
} from './admin-sessions'

beforeEach(() => {
  sessions.clear()
  epochRow = { epoch: 1, password_hash: null }
  failEpochRead = false
  __resetDbModeForTest()
})

describe('password epoch freshness (#683)', () => {
  it('rotates the epoch and invalidates old sessions when the password changes', async () => {
    epochRow.password_hash = 'hash-of-the-old-password'
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)

    // A different password arrives at login.
    await ensurePasswordEpochFresh('the-new-password')

    await expect(validateSessionToken(token)).resolves.toBe(false)
    expect(epochRow.epoch).toBeGreaterThan(1)
  })

  it('records the hash on the first-ever observation without rotating', async () => {
    epochRow.password_hash = null

    await ensurePasswordEpochFresh('first-password')

    // No rotation: the epoch stays at 1 and the hash is recorded.
    expect(epochRow.epoch).toBe(1)
    expect(epochRow.password_hash).not.toBeNull()
  })

  it('does not rotate when the same password is presented again', async () => {
    epochRow.password_hash = null
    await ensurePasswordEpochFresh('same-password')
    const recorded = epochRow.password_hash

    await ensurePasswordEpochFresh('same-password')

    expect(epochRow.password_hash).toBe(recorded)
    expect(epochRow.epoch).toBe(1)
  })

  it('fails closed when the stored hash cannot be read (#660)', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)

    failEpochRead = true
    await ensurePasswordEpochFresh('any-password')
    failEpochRead = false

    // Sessions were revoked rather than left valid under a stale credential.
    await expect(validateSessionToken(token)).resolves.toBe(false)
  })

  it('treats a session written at epoch 0 as valid when the epoch is 0', async () => {
    // Rows written before the password_epoch column existed carry no value; the
    // code reads that as epoch 0 so a fresh install is not invalidated on read.
    epochRow.epoch = 0
    const token = await createSessionToken()

    await expect(validateSessionToken(token)).resolves.toBe(true)
  })

  it('rejects an epoch-0 session once the epoch has moved past 0', async () => {
    epochRow.epoch = 0
    const token = await createSessionToken()

    // Another process rotates the epoch. #661 caches the epoch for a short
    // window, so the change is only visible after that cache expires.
    epochRow.epoch = 1
    vi.useFakeTimers()
    vi.advanceTimersByTime(60_000)

    try {
      await expect(validateSessionToken(token)).resolves.toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})
