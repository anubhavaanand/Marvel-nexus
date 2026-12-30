import crypto from 'crypto'
import { getServiceSupabase } from './service-supabase'

/** Session lifetime (8 hours). */
const SESSION_TTL_MS = 8 * 60 * 60 * 1000

/** In-memory current password epoch (bumped whenever the password changes). */
let currentPasswordEpoch = 0

/** Hash of the ADMIN_PASSWORD value the current epoch was issued under. */
let lastKnownPasswordHash: string | null = null

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex')
}

type StoredPasswordHash = { ok: true; hash: string | null } | { ok: false }

/**
 * Reads the stored ADMIN_PASSWORD hash, distinguishing "no row yet" from
 * "the read itself failed". A failed read must not look like a first run:
 * treating it as one would skip the epoch rotation and leave sessions issued
 * under the old password valid (fail-open, #660).
 */
async function readStoredPasswordHash(): Promise<StoredPasswordHash> {
  if (!(await canUseSessionsTable())) return { ok: false }
  try {
    const supabase = getServiceSupabase()
    const { data, error } = await supabase
      .from('admin_password_epoch')
      .select('password_hash')
      .eq('id', 1)
      .maybeSingle()
    if (error) return { ok: false }
    return { ok: true, hash: (data?.password_hash as string | undefined) ?? null }
  } catch {
    return { ok: false }
  }
}

async function writeStoredPasswordHash(hash: string): Promise<void> {
  if (!(await canUseSessionsTable())) return
  try {
    const supabase = getServiceSupabase()
    await supabase.from('admin_password_epoch').update({ password_hash: hash }).eq('id', 1)
  } catch {
    // Best effort; the in-memory epoch still rotates this process.
  }
}

/**
 * Keeps the session epoch aligned with the current ADMIN_PASSWORD.
 * Called on every successful login: when the stored hash differs from the
 * credential just used, the epoch is bumped so every previously issued
 * admin_session row stops validating (#443). A first-ever observation only
 * records the hash — it must not invalidate legitimate sessions.
 */
export async function ensurePasswordEpochFresh(password: string): Promise<void> {
  const hash = hashPassword(password)
  const stored = await readStoredPasswordHash()

  if (!stored.ok) {
    // Read failed. We cannot tell whether the password changed, so fail closed:
    // rotate the epoch and revoke existing sessions rather than leaving them
    // valid under a possibly-stale credential (#660).
    await rotatePasswordEpoch()
    await revokeAllSessions()
    lastKnownPasswordHash = hash
    return
  }

  if (stored.hash === null) {
    // First-ever observation: record the hash, do not invalidate sessions.
    lastKnownPasswordHash = hash
    await writeStoredPasswordHash(hash)
    return
  }
  if (stored.hash === hash || lastKnownPasswordHash === hash) {
    lastKnownPasswordHash = hash
    return
  }

  await rotatePasswordEpoch()
  await writeStoredPasswordHash(hash)
  lastKnownPasswordHash = hash
}

/**
 * How long a fetched epoch stays authoritative in this process.
 *
 * #661: every session validation used to query `admin_password_epoch`, doubling
 * the auth overhead for a value that only changes when the password changes.
 * The value is cached for a short window instead. A rotation performed in this
 * process updates the cache immediately (see rotatePasswordEpoch), so the TTL
 * only bounds how long another instance can lag — keep it short.
 */
const PASSWORD_EPOCH_TTL_MS = 30_000
let passwordEpochFetchedAt = 0

/**
 * Gets the current password epoch, cached for PASSWORD_EPOCH_TTL_MS.
 * Falls back to the in-memory value if DB is unavailable.
 */
async function getCurrentPasswordEpoch(): Promise<number> {
  if (!(await canUseSessionsTable())) {
    return currentPasswordEpoch
  }
  if (passwordEpochFetchedAt > 0 && Date.now() - passwordEpochFetchedAt < PASSWORD_EPOCH_TTL_MS) {
    return currentPasswordEpoch
  }
  try {
    const supabase = getServiceSupabase()
    const { data, error } = await supabase
      .from('admin_password_epoch')
      .select('epoch')
      .eq('id', 1)
      .maybeSingle()
    if (!error && data) {
      currentPasswordEpoch = data.epoch
      passwordEpochFetchedAt = Date.now()
      return data.epoch
    }
  } catch {
    // Fall back to in-memory
  }
  return currentPasswordEpoch
}

/**
 * Increments the password epoch in the database and updates the in-memory
 * value. Sessions store their epoch at creation, so a bump invalidates them.
 */
export async function rotatePasswordEpoch(): Promise<number> {
  currentPasswordEpoch += 1
  // #661: a rotation in this process must take effect immediately, so refresh
  // the cache stamp alongside the value.
  passwordEpochFetchedAt = Date.now()
  if (!(await canUseSessionsTable())) {
    return currentPasswordEpoch
  }
  try {
    const supabase = getServiceSupabase()
    const { data, error } = await supabase
      .from('admin_password_epoch')
      .update({ epoch: currentPasswordEpoch, updated_at: new Date().toISOString() })
      .eq('id', 1)
      .select('epoch')
      .maybeSingle()
    if (!error && data) {
      currentPasswordEpoch = data.epoch
      passwordEpochFetchedAt = Date.now()
      return data.epoch
    }
  } catch {
    // Keep the in-memory increment.
  }
  // Revoke all existing sessions so the epoch bump takes effect immediately
  // rather than waiting for expiry/pruning. Best-effort.
  void revokeAllSessions().catch(() => {})
  return currentPasswordEpoch
}

/** Re-probe configuration for DB availability. */
const REPROBE_BASE_DELAY_MS = 2000
const REPROBE_MAX_DELAY_MS = 30000
const REPROBE_JITTER_FACTOR = 0.3

interface DBModeState {
  /** Whether the table was available on last successful probe. */
  available: boolean
  /** Timestamp of the last probe attempt (success or failure). */
  lastProbeAt: number
  /** Next scheduled probe time (0 = no pending probe). */
  nextProbeAt: number
  /** Current backoff delay in ms. */
  backoffMs: number
  /** Whether a re-probe is currently in flight. */
  probing: boolean
}

let dbMode: DBModeState = {
  available: false,
  lastProbeAt: 0,
  nextProbeAt: 0,
  backoffMs: REPROBE_BASE_DELAY_MS,
  probing: false,
}

/** Shared in-flight probe promise, used to dedupe concurrent probes. */
let probePromise: Promise<boolean> | null = null

/**
 * #606: when expired sessions were last swept. Validation is the one code path
 * that runs on every authenticated request, so sweeping from here keeps the
 * table bounded even when nobody logs in. Throttled so it costs at most one
 * delete per interval rather than one per request.
 */
const PRUNE_INTERVAL_MS = 60 * 60 * 1000
let lastPruneAt = 0

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

/**
 * Schedules a re-probe with exponential backoff and jitter.
 * Called when a DB operation fails to trigger a future re-check.
 */
function scheduleReprobe(): void {
  if (dbMode.probing) return
  const jitter = dbMode.backoffMs * REPROBE_JITTER_FACTOR * Math.random()
  const delay = Math.min(dbMode.backoffMs + jitter, REPROBE_MAX_DELAY_MS)
  dbMode.nextProbeAt = Date.now() + delay
  // Increase backoff for next failure, capped at max.
  dbMode.backoffMs = Math.min(dbMode.backoffMs * 2, REPROBE_MAX_DELAY_MS)
}

/**
 * Resets backoff to base after a successful probe.
 */
function resetBackoff(): void {
  dbMode.backoffMs = REPROBE_BASE_DELAY_MS
  dbMode.nextProbeAt = 0
}

/**
 * Probes the admin_sessions table to check availability.
 * Updates dbMode state based on result.
 */
async function probeSessionsTable(): Promise<boolean> {
  // Dedupe concurrent probes: reuse the in-flight promise instead of
  // starting a second DB probe.
  if (probePromise) return probePromise

  probePromise = (async () => {
    dbMode.probing = true
    let available = false
    try {
      const supabase = getServiceSupabase()
      const { error } = await supabase.from('admin_sessions').select('token_hash').limit(1)
      available = !error
      dbMode.available = available
      dbMode.lastProbeAt = Date.now()
      if (available) {
        resetBackoff()
      }
      return available
    } catch {
      dbMode.available = false
      dbMode.lastProbeAt = Date.now()
      return false
    } finally {
      dbMode.probing = false
      probePromise = null
      // #510: schedule the retry after clearing `probing`, otherwise the guard
      // inside scheduleReprobe makes these calls no-ops and the backoff never
      // grows.
      if (!available) scheduleReprobe()
    }
  })()

  return probePromise
}

/**
 * Returns true if the sessions table is available, probing if needed.
 * - On first call: probes immediately.
 * - If available: returns true (re-probes opportunistically on write failures).
 * - If unavailable: returns false, but schedules a re-probe with backoff.
 * - Re-probes in the background when nextProbeAt is reached.
 */
async function canUseSessionsTable(): Promise<boolean> {
  const now = Date.now()

  // Never probed yet: probe immediately.
  if (dbMode.lastProbeAt === 0) {
    return probeSessionsTable()
  }

  // Currently available: return true. Writes will trigger re-probe on failure.
  if (dbMode.available) {
    return true
  }

  // Unavailable but re-probe time reached: probe now.
  if (now >= dbMode.nextProbeAt) {
    return probeSessionsTable()
  }

  // Unavailable and re-probe not due yet: return cached false.
  return false
}

/**
 * Creates a new session token and stores its hash in the admin_sessions table.
 * Throws if the table is unavailable — admin sessions require durable revocation.
 */
export async function createSessionToken(): Promise<string> {
  if (!(await canUseSessionsTable())) {
    throw new Error('Admin sessions require the admin_sessions table')
  }

  const token = crypto.randomBytes(32).toString('base64url')
  const supabase = getServiceSupabase()
  const { error } = await supabase.from('admin_sessions').insert({
    token_hash: hashToken(token),
    expires_at: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    password_epoch: await getCurrentPasswordEpoch(),
  })
  if (error) {
    // Write failed: trigger re-probe, but keep dbMode.available=true for now
    // so validations continue to work while we re-check.
    scheduleReprobe()
    throw new Error('Failed to create admin session')
  }

  // Best-effort cleanup of expired rows; never blocks the login path.
  void pruneExpiredSessions().catch(() => {})
  return token
}

/**
 * Validates a session token against the admin_sessions table.
 * Returns false if the table is unavailable — admin sessions require the DB.
 * Keeps using DB-mode validation even after transient errors (re-probes in background).
 */
export async function validateSessionToken(token: string): Promise<boolean> {
  if (!token) return false

  if (!(await canUseSessionsTable())) {
    return false
  }

  const supabase = getServiceSupabase()
  const { data, error } = await supabase
    .from('admin_sessions')
    .select('token_hash, expires_at, password_epoch')
    .eq('token_hash', hashToken(token))
    .maybeSingle()
  if (error || !data) return false
  if (new Date(data.expires_at).getTime() <= Date.now()) {
    // #606: drop the expired row we just found instead of leaving it for
    // createSessionToken to clean up. A failed delete must not change the
    // answer — the token is invalid either way.
    void supabase
      .from('admin_sessions')
      .delete()
      .eq('token_hash', hashToken(token))
      .then(
        () => {},
        () => scheduleReprobe(),
      )
    return false
  }
  // #606: opportunistic sweep so the table does not grow without bound when
  // no one logs in. Throttled, and deliberately not awaited — validation must
  // not pay for maintenance.
  void pruneExpiredSessionsThrottled().catch(() => {})

  const currentEpoch = await getCurrentPasswordEpoch()
  // Rows written before the epoch column existed carry no value; treat them as
  // epoch 0 so a fresh install is not invalidated merely by reading the epoch.
  return (data.password_epoch ?? 0) === currentEpoch
}

/**
 * Revokes a session by deleting it from the admin_sessions table.
 * This provides durable revocation that survives restarts and works across instances.
 */
export async function revokeSessionToken(token: string): Promise<void> {
  if (!token) return

  if (!(await canUseSessionsTable())) {
    // Without the DB we cannot durably revoke; treat as no-op (token would be invalid anyway).
    return
  }

  try {
    const supabase = getServiceSupabase()
    await supabase.from('admin_sessions').delete().eq('token_hash', hashToken(token))
  } catch {
    // Best effort: a failed revoke must not break logout.
    // Trigger re-probe on revoke failure too.
    scheduleReprobe()
  }
}

export async function revokeAllSessions(): Promise<void> {
  if (!(await canUseSessionsTable())) return
  try {
    const supabase = getServiceSupabase()
    await supabase.from('admin_sessions').delete().neq('token_hash', '')
  } catch {
    scheduleReprobe()
  }
}
export async function pruneExpiredSessions(): Promise<void> {
  if (!(await canUseSessionsTable())) return
  try {
    const supabase = getServiceSupabase()
    await supabase.from('admin_sessions').delete().lt('expires_at', new Date().toISOString())
    lastPruneAt = Date.now()
  } catch {
    // Best effort maintenance.
    scheduleReprobe()
  }
}

/**
 * #606: sweep expired sessions at most once per PRUNE_INTERVAL_MS. Called from
 * the validation path so cleanup happens on normal traffic rather than only
 * when someone logs in.
 */
async function pruneExpiredSessionsThrottled(): Promise<void> {
  if (Date.now() - lastPruneAt < PRUNE_INTERVAL_MS) return
  // Claim the slot before awaiting so concurrent validations do not all sweep.
  lastPruneAt = Date.now()
  await pruneExpiredSessions()
}

// Exported for testing: reset internal state between tests.
export function __resetDbModeForTest(): void {
  dbMode = {
    available: false,
    lastProbeAt: 0,
    nextProbeAt: 0,
    backoffMs: REPROBE_BASE_DELAY_MS,
    probing: false,
  }
  // #661: drop the cached epoch so tests re-read it.
  passwordEpochFetchedAt = 0
  probePromise = null
  currentPasswordEpoch = 0
  lastKnownPasswordHash = null
  // #606: re-arm the throttled prune so tests start from a clean slate.
  lastPruneAt = 0
}
