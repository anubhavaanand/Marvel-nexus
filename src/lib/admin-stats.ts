import { getServiceSupabase } from '@/lib/service-supabase'
import { getSafeErrorMessage } from '@/lib/error'

/**
 * Live counts for the admin dashboard, replacing the old hardcoded numbers.
 *
 * #668: this lives outside the `'use server'` action module on purpose. The
 * admin page has already validated the session by the time it renders, so it
 * calls this directly instead of round-tripping through an action that
 * validates the same session a second time. Every export of a `'use server'`
 * module is client-callable, so a function without its own auth check must not
 * live there.
 *
 * Callers MUST have authenticated first.
 */
export interface AdminStats {
  heroes: number
  movies: number
  canonEvents: number
  heroMovieLinks: number
  franchises: number
  latencyMs: number
}

export async function countAdminStats(): Promise<
  { ok: true; stats: AdminStats } | { ok: false; error: string }
> {
  let supabase: ReturnType<typeof getServiceSupabase>
  try {
    supabase = getServiceSupabase()
  } catch {
    console.error('countAdminStats: Supabase service client is not configured')
    return { ok: false, error: 'Service not configured' }
  }
  const startedAt = Date.now()
  const [heroes, movies, canonEvents, heroMovieLinks, franchiseRows] = await Promise.all([
    supabase.from('heroes').select('*', { count: 'exact', head: true }),
    supabase.from('movies').select('*', { count: 'exact', head: true }),
    supabase.from('canon_events').select('*', { count: 'exact', head: true }),
    supabase.from('hero_movies').select('*', { count: 'exact', head: true }),
    supabase.from('heroes').select('franchise'),
  ])
  const error =
    heroes.error ?? movies.error ?? canonEvents.error ?? heroMovieLinks.error ?? franchiseRows.error
  if (error) {
    console.error('countAdminStats query failed:', error)
    return { ok: false, error: getSafeErrorMessage(error, 'Failed to load admin stats') }
  }
  const franchises = new Set((franchiseRows.data ?? []).map((row) => row.franchise)).size
  return {
    ok: true,
    stats: {
      heroes: heroes.count ?? 0,
      movies: movies.count ?? 0,
      canonEvents: canonEvents.count ?? 0,
      heroMovieLinks: heroMovieLinks.count ?? 0,
      franchises,
      latencyMs: Date.now() - startedAt,
    },
  }
}
