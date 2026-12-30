import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS,
  getSupabaseRequestTimeoutMs,
  timeoutFetch,
} from './supabase-fetch'

const original = { ...process.env }

afterEach(() => {
  process.env = { ...original }
})

// #549: the shared wrapper that bounds every Supabase request.
describe('getSupabaseRequestTimeoutMs', () => {
  it('falls back to the default when unset', () => {
    delete process.env.SUPABASE_REQUEST_TIMEOUT_MS
    expect(getSupabaseRequestTimeoutMs()).toBe(DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS)
  })

  it('honours a positive override', () => {
    process.env.SUPABASE_REQUEST_TIMEOUT_MS = '2500'
    expect(getSupabaseRequestTimeoutMs()).toBe(2500)
  })

  it('ignores a non-positive or unparseable override', () => {
    process.env.SUPABASE_REQUEST_TIMEOUT_MS = '0'
    expect(getSupabaseRequestTimeoutMs()).toBe(DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS)
    process.env.SUPABASE_REQUEST_TIMEOUT_MS = 'nonsense'
    expect(getSupabaseRequestTimeoutMs()).toBe(DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS)
  })
})

describe('timeoutFetch', () => {
  it('passes an abort signal to fetch', async () => {
    let seen: RequestInit | undefined
    const stub = vi.fn(async (_input: unknown, init?: RequestInit) => {
      seen = init
      return new Response('ok')
    })
    vi.stubGlobal('fetch', stub)

    await timeoutFetch('https://example.test/rest/v1/')

    expect(stub).toHaveBeenCalledOnce()
    expect(seen?.signal).toBeDefined()
    vi.unstubAllGlobals()
  })

  it('always supplies a signal even when the caller passed one', async () => {
    const controller = new AbortController()
    let seen: RequestInit | undefined
    const stub = vi.fn(async (_input: unknown, init?: RequestInit) => {
      seen = init
      return new Response('ok')
    })
    vi.stubGlobal('fetch', stub)

    await timeoutFetch('https://example.test/rest/v1/', { signal: controller.signal })

    // AbortSignal.any() (Node 20.3+) combines the two; the fallback path always
    // yields a signal, never undefined.
    expect(seen?.signal).toBeDefined()
    vi.unstubAllGlobals()
  })
})
