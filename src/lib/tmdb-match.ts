/**
 * TMDB title matching helpers (#665). Kept out of the 'use server' action file
 * because server-action modules may only export async functions.
 */
export function releaseYear(value: unknown): number | null {
  if (typeof value !== 'string' || value.length < 4) return null
  const year = Number(value.slice(0, 4))
  return Number.isFinite(year) ? year : null
}

/**
 * Picks the title match whose release year is closest to the seed year.
 * Falls back to the first match when neither side has a usable year.
 */
export function pickClosestReleaseYear(
  matches: Array<Record<string, unknown>>,
  seedReleaseDate?: string | null,
): Record<string, unknown> | undefined {
  if (matches.length <= 1) return matches[0]
  const seedYear = releaseYear(seedReleaseDate)
  if (seedYear === null) return matches[0]
  let best = matches[0]
  let bestDistance = Number.POSITIVE_INFINITY
  for (const candidate of matches) {
    const year = releaseYear(candidate.release_date)
    if (year === null) continue
    const distance = Math.abs(year - seedYear)
    if (distance < bestDistance) {
      bestDistance = distance
      best = candidate
    }
  }
  return best
}
