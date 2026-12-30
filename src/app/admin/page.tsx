import type { Metadata } from 'next'
import { checkAdminAuthAction } from '@/app/actions/admin'
import { getAllHeroesForAdmin, type Hero } from '@/lib/supabase'
import AdminClient from '@/components/AdminClient'
import AdminLogin from '@/components/AdminLogin'
import { countAdminStats, type AdminStats } from '@/lib/admin-stats'

// Admin page — noindex so search engines never surface the control panel.
// The auth gate runs before any hero data is fetched, so locked content is
// never serialized to unauthenticated visitors.
export const metadata: Metadata = {
  title: 'Admin | Multiverse Archive',
  description: 'Admin panel for the Multiverse Archive hero database.',
  robots: 'noindex, nofollow',
}

export default async function AdminPage() {
  const isAuthenticated = await checkAdminAuthAction()
  if (!isAuthenticated) {
    return <AdminLogin />
  }

  let initialHeroes: Hero[] = []
  let heroesError: string | null = null
  try {
    initialHeroes = await getAllHeroesForAdmin()
  } catch (error) {
    console.error('Failed to load heroes for admin page:', error)
    heroesError = 'Failed to load heroes. The database may be unavailable.'
  }

  let initialStats: AdminStats | null = null
  let statsError: string | null = null
  // #668: the page has already validated the session above, so count the rows
  // directly instead of calling an action that validates the same session a
  // second time (two session-table queries plus the password-epoch query).
  if (isAuthenticated) {
    try {
      const result = await countAdminStats()
      if (result.ok) initialStats = result.stats
      else statsError = result.error || 'Failed to load admin stats.'
    } catch (error) {
      console.error('Failed to load admin stats:', error)
      statsError = 'Failed to load admin stats. The database may be unavailable.'
    }
  }

  return (
    <AdminClient
      initialHeroes={initialHeroes}
      initialStats={initialStats}
      heroesError={heroesError}
      statsError={statsError}
    />
  )
}
