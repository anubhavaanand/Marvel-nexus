'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Shield,
  Database,
  RefreshCw,
  Plus,
  Film,
  Users,
  Check,
  X,
  Loader2,
  Zap,
  Globe,
  Lock,
  AlertTriangle,
} from 'lucide-react'
import type { Hero } from '@/lib/supabase'
import HeroManager from '@/components/admin/HeroManager'
import AdminLogin from '@/components/AdminLogin'
import {
  logoutAdminAction,
  checkAdminAuthAction,
  testDatabaseConnectionAction,
} from '@/app/actions/admin'
import {
  createCanonEventsAction,
  getAdminStatsAction,
  getLastSeededStatusAction,
  seedDemoHeroesAction,
  syncMoviesAction,
  type AdminStats,
} from '@/app/actions/seed'

// Malformed env values must not crash the dashboard render (#449).
function safeSupabaseHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return 'Invalid URL'
  }
}

interface SeedStatus {
  heroes: 'idle' | 'loading' | 'success' | 'error'
  movies: 'idle' | 'loading' | 'success' | 'error'
  events: 'idle' | 'loading' | 'success' | 'error'
}

interface AdminClientProps {
  initialHeroes: Hero[]
  initialStats?: AdminStats | null
  heroesError?: string | null
  statsError?: string | null
}

export default function AdminPage({
  initialHeroes,
  initialStats = null,
  heroesError = null,
  statsError = null,
}: AdminClientProps) {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [seedStatus, setSeedStatus] = useState<SeedStatus>({
    heroes: 'idle',
    movies: 'idle',
    events: 'idle',
  })
  // #492: keep the server's failure message so the admin can diagnose it.
  const [seedErrors, setSeedErrors] = useState<
    Partial<Record<'heroes' | 'movies' | 'events', string>>
  >({})
  // #691: non-fatal notes from a successful seed (e.g. posters skipped without
  // TMDB_API_KEY). Rendered as an amber notice, not a red error.
  const [seedNotes, setSeedNotes] = useState<
    Partial<Record<'heroes' | 'movies' | 'events', string>>
  >({})

  const [lastSeeded, setLastSeeded] = useState<
    Record<'heroes' | 'movies' | 'events', string | null>
  >({
    heroes: null,
    movies: null,
    events: null,
  })
  const [seedConfirm, setSeedConfirm] = useState<'heroes' | 'movies' | 'events' | null>(null)
  const [connectionStatus, setConnectionStatus] = useState<'unknown' | 'connected' | 'error'>(
    'unknown',
  )
  const [connectionTesting, setConnectionTesting] = useState(false)
  const [connectionLatency, setConnectionLatency] = useState<number | null>(null)
  const [connectionError, setConnectionError] = useState('')
  const [stats, setStats] = useState<AdminStats | null>(initialStats)
  // #493: distinguish "loaded fine" from "kept old numbers because the refresh failed".
  const [statsStale, setStatsStale] = useState(false)
  const router = useRouter()
  // True until the server session check finishes, so authenticated admins
  // never see the login form flash (#450).
  const [authChecking, setAuthChecking] = useState(true)

  // Check if already authenticated (server session check)
  useEffect(() => {
    const checkAuth = async () => {
      let isAuth = false
      try {
        isAuth = await checkAdminAuthAction()
      } catch {
        isAuth = false
      } finally {
        setIsAuthenticated(isAuth)
        setAuthChecking(false)
      }
    }
    requestAnimationFrame(() => {
      checkAuth()
    })
  }, [])

  // Load last-seeded timestamps once the admin is authenticated so operators
  // see history from previous sessions too, not just seeds run in this tab
  // (#372). #669: this must wait for authentication — the action calls
  // requireAdmin(), so firing it on the login screen guaranteed a failed
  // request and server-log noise on every unauthenticated page load.
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    const loadLastSeeded = async () => {
      try {
        const result = await getLastSeededStatusAction()
        if (!cancelled && result.ok) setLastSeeded(result.lastSeeded)
      } catch {
        // Non-fatal: the admin panel works without seed history.
      }
    }
    loadLastSeeded()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated])

  const handleLogout = async () => {
    await logoutAdminAction()
    setIsAuthenticated(false)
    // Reset all panel state so a subsequent login cannot display the previous
    // session's numbers (issue #781)
    setSeedStatus({ heroes: 'idle', movies: 'idle', events: 'idle' })
    setSeedErrors({})
    setLastSeeded({ heroes: null, movies: null, events: null })
    setSeedConfirm(null)
    setConnectionStatus('unknown')
    setConnectionTesting(false)
    setConnectionLatency(null)
    setConnectionError('')
    setStats(null)
    setStatsStale(false)
    router.refresh()
  }

  // If not authenticated, defer to the shared AdminLogin component so there is a
  // single login implementation (issue #431). It uses router.refresh() on
  // success, which re-runs the server session check.
  if (!isAuthenticated) {
    if (authChecking) {
      return (
        <main className="min-h-screen flex items-center justify-center px-4">
          <div className="flex flex-col items-center gap-3 text-neutral-400" role="status">
            <div className="w-6 h-6 border-2 border-cyan-500/40 border-t-cyan-400 rounded-full animate-spin" />
            <span className="text-sm">Checking access…</span>
          </div>
        </main>
      )
    }
    return <AdminLogin />
  }

  const checkConnection = async () => {
    setConnectionTesting(true)
    setConnectionStatus('unknown')
    setConnectionError('')
    setConnectionLatency(null)
    try {
      const result = await testDatabaseConnectionAction()
      if (result.ok) {
        setConnectionStatus('connected')
        setConnectionLatency(result.latencyMs ?? null)
      } else {
        setConnectionStatus('error')
        setConnectionError(result.error || 'Connection failed')
      }
    } catch {
      setConnectionStatus('error')
      setConnectionError('Connection failed')
    } finally {
      setConnectionTesting(false)
    }
  }

  const refreshStats = async () => {
    try {
      const result = await getAdminStatsAction()
      if (result.ok) {
        setStats(result.stats)
        setStatsStale(false)
      } else {
        // #493: surface the failure instead of leaving silently stale numbers.
        setStatsStale(true)
      }
    } catch {
      // Keep the last known stats, but flag them as possibly stale (#493).
      setStatsStale(true)
    }
  }

  const runSeedAction = async (
    key: 'heroes' | 'movies' | 'events',
    action: () => Promise<{
      ok: boolean
      error?: string
      lastSeeded?: string
      skippedEvents?: number
      skippedEventNames?: string[]
      // #691: movie sync reports when TMDB enrichment was skipped.
      note?: string
    }>,
  ) => {
    // If not yet confirmed, request confirmation and return.
    // #525: re-arming clears the stale success/error icon so a retry is visible.
    if (seedConfirm !== key) {
      setSeedConfirm(key)
      setSeedStatus((prev) => ({ ...prev, [key]: 'idle' }))
      return
    }

    // Confirmed - run the action
    setSeedStatus((prev) => ({ ...prev, [key]: 'loading' }))
    setSeedConfirm(null)
    try {
      const result = await action()
      if (!result.ok) {
        setSeedStatus((prev) => ({ ...prev, [key]: 'error' }))
        setSeedErrors((prev) => ({ ...prev, [key]: result.error ?? 'Seed action failed' }))
        return
      }
      setSeedStatus((prev) => ({ ...prev, [key]: 'success' }))
      setSeedErrors((prev) => ({ ...prev, [key]: undefined }))
      if (result.lastSeeded) {
        setLastSeeded((prev) => ({ ...prev, [key]: result.lastSeeded }))
      }
      // #691: tell the operator when posters were skipped because TMDB_API_KEY
      // is not configured. This is a notice, not a failure — the seed itself
      // succeeded, so it must not render in the red error banner.
      if (result.note) {
        setSeedNotes((prev) => ({ ...prev, [key]: result.note }))
        console.warn(`[admin-seed] ${key}: ${result.note}`)
      }
      // #572: surface skipped canon events in the admin UI.
      if (result.skippedEvents && result.skippedEvents > 0) {
        const names = result.skippedEventNames?.join(', ') ?? 'unknown'
        console.warn(`[admin-seed] ${key} seed skipped ${result.skippedEvents} events: ${names}`)
        setSeedErrors((prev) => ({
          ...prev,
          [key]: `Seeded successfully but skipped ${result.skippedEvents} canon events (${names}). Check server logs for details.`,
        }))
      }
      // #445: re-pull server props so HeroManager/stat cards reflect the new rows.
      router.refresh()
      await refreshStats()
    } catch {
      // #820: never leave an armed confirmation behind after a failure.
      setSeedConfirm(null)
      setSeedStatus((prev) => ({ ...prev, [key]: 'error' }))
      setSeedErrors((prev) => ({
        ...prev,
        [key]: 'Seed request failed before a response was received',
      }))
    }
  }

  const seedHeroes = () => runSeedAction('heroes', seedDemoHeroesAction)
  const seedMovies = () => runSeedAction('movies', syncMoviesAction)
  const seedEvents = () => runSeedAction('events', createCanonEventsAction)

  const getStatusIcon = (status: 'idle' | 'loading' | 'success' | 'error') => {
    switch (status) {
      case 'loading':
        return <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
      case 'success':
        return <Check className="w-5 h-5 text-green-400" />
      case 'error':
        return <X className="w-5 h-5 text-red-400" />
      default:
        return null
    }
  }

  return (
    <main className="min-h-screen px-4 sm:px-8 pt-8 pb-32">
      {/* Header */}
      <header className="text-center mb-12 pt-8">
        <div className="flex items-center justify-center gap-3 mb-4">
          <Shield className="w-8 h-8 text-cyan-400" />
          <span className="text-sm font-mono text-cyan-400 tracking-widest uppercase">
            Authenticated Session
          </span>
          <Shield className="w-8 h-8 text-cyan-400" />
        </div>

        <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold font-orbitron text-center mb-4">
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-blue-500 to-cyan-400 text-glow">
            ADMIN PANEL
          </span>
        </h1>

        <p className="text-neutral-400 max-w-2xl mx-auto text-lg font-inter">
          Database management, TMDB sync, and content configuration.
        </p>

        {/* Logout Button */}
        <Button
          onClick={handleLogout}
          variant="outline"
          className="mt-4 border-red-500/50 text-red-400 hover:bg-red-950/50"
        >
          <Lock className="w-4 h-4 mr-2" />
          Logout
        </Button>
      </header>

      {/* Load-error banners: surface DB/auth failures instead of swallowing them. */}

      {Object.values(seedErrors).some(Boolean) && (
        <div className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {(Object.entries(seedErrors) as [string, string | undefined][])
            .filter(([, msg]) => Boolean(msg))
            .map(([key, msg]) => (
              <p key={key}>
                {key}: {msg}
              </p>
            ))}
        </div>
      )}

      {Object.values(seedNotes).some(Boolean) && (
        <div className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {(Object.entries(seedNotes) as [string, string | undefined][])
            .filter(([, msg]) => Boolean(msg))
            .map(([key, msg]) => (
              <p key={key}>
                {key}: {msg}
              </p>
            ))}
        </div>
      )}

      {statsStale && (
        <div className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Stats could not be refreshed — the numbers below may be outdated.
        </div>
      )}

      {(heroesError || statsError) && (
        <div className="max-w-4xl mx-auto mb-8 space-y-3">
          {heroesError && <ErrorBanner message={heroesError} onRetry={() => router.refresh()} />}
          {statsError && <ErrorBanner message={statsError} onRetry={() => router.refresh()} />}
        </div>
      )}

      <div className="max-w-4xl mx-auto space-y-8">
        {/* Connection Status Card */}
        <motion.div
          className="glass-panel rounded-2xl p-6"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-orbitron text-white flex items-center gap-3">
              <Database className="w-6 h-6 text-cyan-400" />
              Supabase Connection
            </h2>
            <Badge
              className={`font-mono ${
                connectionStatus === 'connected'
                  ? 'bg-green-950/50 border-green-500/50 text-green-400'
                  : connectionStatus === 'error'
                    ? 'bg-red-950/50 border-red-500/50 text-red-400'
                    : 'bg-neutral-800/50 border-neutral-600/50 text-neutral-400'
              }`}
            >
              {connectionStatus === 'connected'
                ? `CONNECTED${connectionLatency != null ? ` • ${connectionLatency}ms` : ''}`
                : connectionStatus === 'error'
                  ? connectionError || 'CONNECTION FAILED'
                  : 'UNKNOWN'}
            </Badge>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1 p-4 bg-neutral-800/30 rounded-lg">
              <p className="text-sm text-neutral-400 mb-2">URL</p>
              <code className="text-xs text-cyan-400 font-mono break-all">
                {process.env.NEXT_PUBLIC_SUPABASE_URL
                  ? safeSupabaseHost(process.env.NEXT_PUBLIC_SUPABASE_URL)
                  : 'Not configured'}
              </code>
            </div>
            <Button
              onClick={checkConnection}
              disabled={connectionTesting}
              className="bg-cyan-600 hover:bg-cyan-700 text-white font-orbitron"
            >
              <RefreshCw className={`w-4 h-4 mr-2 ${connectionTesting ? 'animate-spin' : ''}`} />
              {connectionTesting ? 'Testing...' : 'Test Connection'}
            </Button>
          </div>
        </motion.div>

        {/* Seed Data Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Seed Heroes */}
          <motion.div
            className="glass-panel rounded-2xl p-6"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <div className="flex items-center gap-3 mb-4">
              <Users className="w-8 h-8 text-cyan-400" />
              <div>
                <h3 className="font-orbitron text-white">Heroes</h3>
                <p className="text-xs text-neutral-400">
                  {stats ? `${stats.heroes} heroes in database` : 'Heroes from every franchise'}
                </p>
              </div>
              {getStatusIcon(seedStatus.heroes)}
            </div>

            <p className="text-sm text-neutral-400 mb-4">
              Seed hero data from all franchises - Marvel, DC, Anime, and more.
            </p>

            <div className="flex items-center gap-2">
              <Button
                onClick={seedHeroes}
                disabled={seedStatus.heroes === 'loading'}
                className={`w-full font-orbitron disabled:opacity-50 ${
                  seedStatus.heroes === 'loading'
                    ? 'bg-cyan-600 hover:bg-cyan-700 text-white'
                    : seedConfirm === 'heroes'
                      ? 'bg-yellow-600 hover:bg-yellow-700 text-white'
                      : 'bg-cyan-600 hover:bg-cyan-700 text-white'
                }`}
              >
                {seedStatus.heroes === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Seeding...
                  </>
                ) : seedConfirm === 'heroes' ? (
                  <>
                    <AlertTriangle className="w-4 h-4 mr-2" />
                    Confirm Seed Heroes?
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 mr-2" />
                    Seed Heroes
                  </>
                )}
              </Button>
              {seedConfirm === 'heroes' && (
                <button
                  type="button"
                  onClick={() => {
                    setSeedConfirm(null)
                    setSeedStatus((prev) => ({ ...prev, heroes: 'idle' }))
                  }}
                  className="text-xs text-neutral-400 hover:text-white underline"
                >
                  Cancel
                </button>
              )}
            </div>
            <p className="text-xs text-neutral-500 mt-2 text-center">
              Last seeded:{' '}
              {lastSeeded.heroes ? new Date(lastSeeded.heroes).toLocaleString() : 'never'}
            </p>
          </motion.div>
          <motion.div
            className="glass-panel rounded-2xl p-6"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <div className="flex items-center gap-3 mb-4">
              <Film className="w-8 h-8 text-purple-400" />
              <div>
                <h3 className="font-orbitron text-white">Movies</h3>
                <p className="text-xs text-neutral-400">
                  {stats ? `${stats.movies} movies in database` : 'Movies from the MCU'}
                </p>
              </div>
              {getStatusIcon(seedStatus.movies)}
            </div>

            <p className="text-sm text-neutral-400 mb-4">
              Seed MCU movie data from Phase 1-5 with posters and ratings.
            </p>

            <div className="flex items-center gap-2">
              <Button
                onClick={seedMovies}
                disabled={seedStatus.movies === 'loading'}
                className={`w-full font-orbitron disabled:opacity-50 ${
                  seedStatus.movies === 'loading'
                    ? 'bg-purple-600 hover:bg-purple-700 text-white'
                    : seedConfirm === 'movies'
                      ? 'bg-yellow-600 hover:bg-yellow-700 text-white'
                      : 'bg-purple-600 hover:bg-purple-700 text-white'
                }`}
              >
                {seedStatus.movies === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Syncing...
                  </>
                ) : seedConfirm === 'movies' ? (
                  <>
                    <AlertTriangle className="w-4 h-4 mr-2" />
                    Confirm Sync Movies?
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Sync Movies
                  </>
                )}
              </Button>
              {seedConfirm === 'movies' && (
                <button
                  type="button"
                  onClick={() => {
                    setSeedConfirm(null)
                    setSeedStatus((prev) => ({ ...prev, movies: 'idle' }))
                  }}
                  className="text-xs text-neutral-400 hover:text-white underline"
                >
                  Cancel
                </button>
              )}
            </div>
            <p className="text-xs text-neutral-500 mt-2 text-center">
              Last seeded:{' '}
              {lastSeeded.movies ? new Date(lastSeeded.movies).toLocaleString() : 'never'}
            </p>
          </motion.div>

          {/* Seed Canon Events */}
          <motion.div
            className="glass-panel rounded-2xl p-6"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <div className="flex items-center gap-3 mb-4">
              <Zap className="w-8 h-8 text-red-400" />
              <div>
                <h3 className="font-orbitron text-white">Canon Events</h3>
                <p className="text-xs text-neutral-400">
                  {stats ? `${stats.canonEvents} fixed points in database` : 'Fixed points ready'}
                </p>
              </div>
              {getStatusIcon(seedStatus.events)}
            </div>

            <p className="text-sm text-neutral-400 mb-4">
              Seed canon events with glitch levels and fixed point markers.
            </p>

            <div className="flex items-center gap-2">
              <Button
                onClick={seedEvents}
                disabled={seedStatus.events === 'loading'}
                className={`w-full font-orbitron disabled:opacity-50 ${
                  seedStatus.events === 'loading'
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : seedConfirm === 'events'
                      ? 'bg-yellow-600 hover:bg-yellow-700 text-white'
                      : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                {seedStatus.events === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Creating...
                  </>
                ) : seedConfirm === 'events' ? (
                  <>
                    <AlertTriangle className="w-4 h-4 mr-2" />
                    Confirm Create Events?
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 mr-2" />
                    Create Events
                  </>
                )}
              </Button>
              {seedConfirm === 'events' && (
                <button
                  type="button"
                  onClick={() => {
                    setSeedConfirm(null)
                    setSeedStatus((prev) => ({ ...prev, events: 'idle' }))
                  }}
                  className="text-xs text-neutral-400 hover:text-white underline"
                >
                  Cancel
                </button>
              )}
            </div>
            <p className="text-xs text-neutral-500 mt-2 text-center">
              Last seeded:{' '}
              {lastSeeded.events ? new Date(lastSeeded.events).toLocaleString() : 'never'}
            </p>
          </motion.div>
        </div>

        {/* Hero Manager Section */}
        <motion.div
          className="glass-panel rounded-2xl p-6"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <div className="flex items-center gap-3 mb-6">
            <Users className="w-8 h-8 text-cyan-400" />
            <h2 className="text-xl font-orbitron text-white">Hero Manager</h2>
          </div>

          <HeroManager initialHeroes={initialHeroes} onChanged={refreshStats} />
        </motion.div>

        {/* Quick Stats & Links */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Database Status */}
          <motion.div
            className="glass-panel rounded-2xl p-6"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
          >
            <h2 className="text-xl font-orbitron text-white mb-6">Database Status</h2>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Heroes" value={stats ? String(stats.heroes) : '—'} color="cyan" />
              <Stat label="Movies" value={stats ? String(stats.movies) : '—'} color="purple" />
              <Stat
                label="Canon Events"
                value={stats ? String(stats.canonEvents) : '—'}
                color="red"
              />
              <Stat
                label="Franchises"
                value={stats ? String(stats.franchises) : '—'}
                color="yellow"
              />
            </div>
          </motion.div>

          {/* Quick Access */}
          <motion.div
            className="glass-panel rounded-2xl p-6"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
          >
            <h2 className="text-xl font-orbitron text-white mb-6">Quick Links</h2>
            <div className="space-y-3">
              <Button
                variant="ghost"
                className="w-full justify-start text-neutral-300 hover:text-cyan-400 hover:bg-cyan-950/30"
                asChild
              >
                <a href="/" target="_blank" rel="noopener noreferrer">
                  <Globe className="w-4 h-4 mr-3" />
                  View Live Site
                </a>
              </Button>
              <Button
                variant="ghost"
                className="w-full justify-start text-neutral-300 hover:text-purple-400 hover:bg-purple-950/30"
                asChild
              >
                <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer">
                  <Database className="w-4 h-4 mr-3" />
                  Open Supabase Dashboard
                </a>
              </Button>
              <Button
                variant="ghost"
                className="w-full justify-start text-neutral-300 hover:text-green-400 hover:bg-green-950/30"
                asChild
              >
                <a
                  href="https://github.com/anubhavaanand/Marvel-nexus"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <div className="w-4 h-4 mr-3 rounded-full border border-current flex items-center justify-center text-[10px] font-bold">
                    GH
                  </div>
                  View GitHub Repo
                </a>
              </Button>
            </div>
          </motion.div>
        </div>
      </div>
    </main>
  )
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  const colorClasses: Record<string, string> = {
    cyan: 'text-cyan-400 border-cyan-500/30 bg-cyan-950/30',
    purple: 'text-purple-400 border-purple-500/30 bg-purple-950/30',
    red: 'text-red-400 border-red-500/30 bg-red-950/30',
    yellow: 'text-yellow-400 border-yellow-500/30 bg-yellow-950/30',
  }

  return (
    <div className={`p-4 rounded-xl border ${colorClasses[color]}`}>
      <p className="text-3xl font-orbitron font-bold">{value}</p>
      <p className="text-xs text-neutral-400 mt-1">{label}</p>
    </div>
  )
}

/**
 * Generic error banner for admin load failures. Details are logged server-side;
 * the UI shows only a generic message so nothing sensitive leaks.
 */
function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 p-4 rounded-lg border border-red-500/50 bg-red-950/30 text-red-200">
      <div className="flex items-center gap-3">
        <AlertTriangle className="w-5 h-5 shrink-0 text-red-400" />
        <div>
          <p className="font-medium text-red-100">{message}</p>
          <p className="text-xs text-red-300/70">
            Check the server logs for details. Retrying will re-fetch the panel data.
          </p>
        </div>
      </div>
      <Button
        onClick={onRetry}
        variant="outline"
        className="border-red-500/50 text-red-300 hover:bg-red-950/50 shrink-0"
      >
        <RefreshCw className="w-4 h-4 mr-2" />
        Retry
      </Button>
    </div>
  )
}
