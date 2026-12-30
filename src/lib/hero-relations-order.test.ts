import { describe, expect, it } from 'vitest'
import type { CanonEvent, Movie } from './supabase'
import { sortHeroRelations } from './supabase'

function movie(overrides: Partial<Movie> = {}): Movie {
  return {
    id: 'm1',
    tmdb_id: 1,
    title: 'Iron Man',
    release_date: '2008-05-02',
    phase: 'Phase 1',
    poster_url: '',
    tmdb_rating: null,
    ...overrides,
  }
}

function event(overrides: Partial<CanonEvent> = {}): CanonEvent {
  return {
    id: 'e1',
    hero_id: 'h1',
    description: 'Tony Stark reveals he is Iron Man',
    is_fixed_point: true,
    glitch_level: 6,
    ...overrides,
  }
}

// #532: nested relations have no ORDER BY in the query, so the app sorts them
// deterministically instead of relying on database-defined order.
describe('sortHeroRelations', () => {
  it('orders canon events by created_at then id', () => {
    const sorted = sortHeroRelations(
      [
        event({ id: 'e3', created_at: '2021-01-01T00:00:00Z' }),
        event({ id: 'e1', created_at: '2019-01-01T00:00:00Z' }),
        event({ id: 'e2', created_at: '2020-01-01T00:00:00Z' }),
      ],
      [],
    )

    expect(sorted.canonEvents.map((e) => e.id)).toEqual(['e1', 'e2', 'e3'])
  })

  it('breaks created_at ties with the event id', () => {
    const sorted = sortHeroRelations(
      [
        event({ id: 'e2', created_at: '2020-01-01T00:00:00Z' }),
        event({ id: 'e1', created_at: '2020-01-01T00:00:00Z' }),
      ],
      [],
    )

    expect(sorted.canonEvents.map((e) => e.id)).toEqual(['e1', 'e2'])
  })

  it('orders hero movies by release date, then title', () => {
    const sorted = sortHeroRelations(
      [],
      [
        { movies: movie({ id: 'm3', title: 'Endgame', release_date: '2019-04-26' }) },
        { movies: movie({ id: 'm1', title: 'Iron Man', release_date: '2008-05-02' }) },
        { movies: movie({ id: 'm2', title: 'Avengers', release_date: '2012-05-04' }) },
      ],
    )

    expect(sorted.heroMovies.map((hm) => hm.movies.id)).toEqual(['m1', 'm2', 'm3'])
  })

  it('does not mutate the input arrays', () => {
    const events = [event({ id: 'e2', created_at: '2020-01-01T00:00:00Z' }), event()]

    sortHeroRelations(events, [])

    expect(events.map((e) => e.id)).toEqual(['e2', 'e1'])
  })
})
