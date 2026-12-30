const { getSupabaseRequestTimeoutMs, timeoutFetch } = require('../supabase-fetch')

const original = { ...process.env }

afterEach(() => {
  process.env = { ...original }
})

// #549: the scripts share the same timeout contract as the app.
describe('getSupabaseRequestTimeoutMs', () => {
  it('defaults to 10s', () => {
    delete process.env.SUPABASE_REQUEST_TIMEOUT_MS
    expect(getSupabaseRequestTimeoutMs()).toBe(10000)
  })

  it('honours a positive override and ignores garbage', () => {
    process.env.SUPABASE_REQUEST_TIMEOUT_MS = '3000'
    expect(getSupabaseRequestTimeoutMs()).toBe(3000)
    process.env.SUPABASE_REQUEST_TIMEOUT_MS = 'abc'
    expect(getSupabaseRequestTimeoutMs()).toBe(10000)
  })
})

describe('timeoutFetch', () => {
  it('passes an abort signal to fetch', async () => {
    let seen
    const stub = async (input, init) => {
      seen = init
      return { ok: true }
    }
    global.fetch = stub

    await timeoutFetch('https://example.test/rest/v1/', {})

    expect(seen.signal).toBeDefined()
    delete global.fetch
  })
})
