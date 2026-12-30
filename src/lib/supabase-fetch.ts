/**
 * Shared fetch wrapper for every Supabase client (#549).
 *
 * A Supabase call with a stalled TCP connection hangs indefinitely. None of the
 * clients configured a timeout, so a hung request could block a server
 * component, a server action, or the health check forever.
 *
 * The wrapper attaches an AbortSignal to each request; the timeout is read from
 * SUPABASE_REQUEST_TIMEOUT_MS (milliseconds) and defaults to 10s.
 */

export const DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS = 10_000

export function getSupabaseRequestTimeoutMs(): number {
  const raw = process.env.SUPABASE_REQUEST_TIMEOUT_MS
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS
}

/**
 * Wraps fetch so every request aborts after the configured timeout.
 * An existing caller-supplied signal is preserved: the two abort reasons are
 * combined via AbortSignal.any when available.
 */
export function timeoutFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const timeoutMs = getSupabaseRequestTimeoutMs()
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const existing = init?.signal
  const signal =
    existing && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([existing, timeoutSignal])
      : timeoutSignal
  return fetch(input, { ...init, signal })
}
