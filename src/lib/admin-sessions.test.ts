import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

const store = new Map<string, { token_hash: string; expires_at: string }>()

let shouldError = false
let probeCount = 0

vi.mock('./service-supabase', () => ({
  getServiceSupabase: () => ({
    from: () => ({
      select: () => ({
        limit: async () => {
          probeCount += 1
          if (shouldError) return { error: { message: 'transient error' } }
          return { error: null }
        },
        eq: (col: string, val: string) => ({
          maybeSingle: async () => {
            if (shouldError) return { data: null, error: { message: 'transient error' } }
            const row = store.get(val)
            if (!row) return { data: null, error: null }
            return { data: row, error: null }
          },
        }),
      }),
      insert: async (row: { token_hash: string; expires_at: string }) => {
        if (shouldError) return { error: { message: 'transient error' } }
        store.set(row.token_hash, row)
        return { error: null }
      },
      delete: () => ({
        eq: async (col: string, val: string) => {
          if (shouldError) return { error: { message: 'transient error' } }
          if (col === 'token_hash') store.delete(val)
          return {}
        },
        lt: async () => {
          if (shouldError) return { error: { message: 'transient error' } }
          return {}
        },
        neq: async () => {
          if (shouldError) return { error: { message: 'transient error' } }
          store.clear()
          return {}
        },
      }),
      update: () => ({
        eq: async () => ({ error: null }),
      }),
    }),
  }),
}))

import {
  createSessionToken,
  revokeSessionToken,
  validateSessionToken,
  ensurePasswordEpochFresh,
  __resetDbModeForTest,
} from './admin-sessions'

beforeEach(() => {
  store.clear()
  shouldError = false
  probeCount = 0
  __resetDbModeForTest()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('admin session tokens', () => {
  it('creates a token that validates', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)
  })

  it('rejects an empty or malformed token', async () => {
    await expect(validateSessionToken('')).resolves.toBe(false)
    await expect(validateSessionToken('not-a-token')).resolves.toBe(false)
  })

  it('rejects a tampered token', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(`${token}x`)).resolves.toBe(false)
  })

  it('rejects a revoked token', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)
    await revokeSessionToken(token)
    await expect(validateSessionToken(token)).resolves.toBe(false)
  })

  it('treats revoking an empty token as a no-op', async () => {
    await expect(revokeSessionToken('')).resolves.toBeUndefined()
  })
})

describe('transient DB error recovery (re-probe)', () => {
  beforeEach(() => {
    store.clear()
    shouldError = false
    probeCount = 0
    __resetDbModeForTest()
  })

  it('recovers after a transient error on initial probe', async () => {
    shouldError = true
    await expect(createSessionToken()).rejects.toThrow(
      'Admin sessions require the admin_sessions table',
    )

    vi.useFakeTimers()
    vi.advanceTimersByTime(3000)

    shouldError = false
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)
  })

  it('continues validating during transient write errors', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)

    shouldError = true
    await expect(createSessionToken()).rejects.toThrow('Failed to create admin session')

    // Validation may fail during the error, but dbMode is NOT permanently disabled.
    // After recovery, validation works again.

    vi.useFakeTimers()
    vi.advanceTimersByTime(3000)
    shouldError = false
    const token2 = await createSessionToken()
    await expect(validateSessionToken(token2)).resolves.toBe(true)
  })

  it('recovers validation after transient read error', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)

    shouldError = true
    await expect(validateSessionToken(token)).resolves.toBe(false)

    vi.useFakeTimers()
    vi.advanceTimersByTime(3000)
    shouldError = false
    await expect(validateSessionToken(token)).resolves.toBe(true)
  })

  it('revoke triggers re-probe on error but does not throw', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)

    shouldError = true
    await expect(revokeSessionToken(token)).resolves.toBeUndefined()

    vi.useFakeTimers()
    vi.advanceTimersByTime(3000)
    shouldError = false
    const token2 = await createSessionToken()
    await expect(validateSessionToken(token2)).resolves.toBe(true)
  })
})

describe('probe deduplication (concurrency)', () => {
  beforeEach(() => {
    store.clear()
    shouldError = false
    probeCount = 0
    __resetDbModeForTest()
  })

  it('dedupes concurrent probes into a single DB probe', async () => {
    const [a, b] = await Promise.all([createSessionToken(), createSessionToken()])
    expect(typeof a).toBe('string')
    expect(typeof b).toBe('string')
    expect(probeCount).toBe(1)
  })
})

describe('ensurePasswordEpochFresh fail-closed (#660)', () => {
  beforeEach(() => {
    store.clear()
    shouldError = false
    probeCount = 0
    __resetDbModeForTest()
  })

  afterEach(() => {
    shouldError = false
  })

  it('revokes existing sessions when the stored-hash read fails', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)

    shouldError = true
    await ensurePasswordEpochFresh('right-password')
    shouldError = false

    await expect(validateSessionToken(token)).resolves.toBe(false)
  })

  it('keeps sessions valid on a genuine first run', async () => {
    const token = await createSessionToken()
    await expect(validateSessionToken(token)).resolves.toBe(true)

    await ensurePasswordEpochFresh('right-password')

    await expect(validateSessionToken(token)).resolves.toBe(true)
  })
})

// #606: an expired row used to be left in the table until someone logged in,
// so admin_sessions could grow without bound (and retained old token hashes).
describe('expired session cleanup (#606)', () => {
  beforeEach(() => {
    store.clear()
    shouldError = false
    probeCount = 0
    __resetDbModeForTest()
  })

  function backdateAllSessions() {
    const past = new Date(Date.now() - 60_000).toISOString()
    for (const row of store.values()) row.expires_at = past
  }

  it('deletes the expired row that validation just rejected', async () => {
    const token = await createSessionToken()
    backdateAllSessions()
    expect(store.size).toBe(1)

    await expect(validateSessionToken(token)).resolves.toBe(false)
    // The delete is fire-and-forget; give it a tick to settle.
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(store.size).toBe(0)
  })

  it('does not delete a session that is still valid', async () => {
    const token = await createSessionToken()

    await expect(validateSessionToken(token)).resolves.toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(store.size).toBe(1)
  })
})
