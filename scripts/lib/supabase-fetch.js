// #549: shared fetch wrapper so every Supabase client is bounded by a timeout.
// Kept in CommonJS because the scripts run outside the Next.js build.
const DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS = 10000

function getSupabaseRequestTimeoutMs() {
  const raw = process.env.SUPABASE_REQUEST_TIMEOUT_MS
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS
}

function timeoutFetch(input, init) {
  const timeoutSignal = AbortSignal.timeout(getSupabaseRequestTimeoutMs())
  const existing = init && init.signal
  const signal =
    existing && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([existing, timeoutSignal])
      : timeoutSignal
  return fetch(input, Object.assign({}, init, { signal }))
}

module.exports = { DEFAULT_SUPABASE_REQUEST_TIMEOUT_MS, getSupabaseRequestTimeoutMs, timeoutFetch }
