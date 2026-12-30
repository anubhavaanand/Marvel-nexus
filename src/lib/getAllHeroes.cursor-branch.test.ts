import { beforeEach, describe, expect, it, vi } from 'vitest'

// #686: the cursor branch of getAllHeroes (#417) must keep issuing a keyset
// query — order('id'), gt('id', cursor), limit(pageSize). Without a test, a
// regression back to name ordering or a dropped filter would silently skip or
// duplicate heroes. The mock below records the query shape instead of hitting
// a database, so the assertions are about the request, not about fixture data.

interface RecordedQuery {
  table: string
  columns: string
  orders: Array<{ column: string; ascending?: boolean }>
  filters: Array<{ op: string; column: string; value: unknown }>
  limit: number | null
  range: [number, number] | null
}

let recorded: RecordedQuery[] = []
let rowsForCursor: Array<Record<string, unknown>> = []

interface QueryChain extends PromiseLike<{ data: unknown[] | null; error: null }> {
  from(table: string): QueryChain
  select(columns: string): QueryChain
  order(column: string, opts?: { ascending?: boolean }): QueryChain
  gt(column: string, value: unknown): QueryChain
  limit(n: number): QueryChain
  range(start: number, end: number): QueryChain
  maybeSingle(): Promise<{ data: unknown[] | null; error: null }>
}

function makeQuery(): QueryChain {
  const entry: RecordedQuery = {
    table: '',
    columns: '',
    orders: [],
    filters: [],
    limit: null,
    range: null,
  }

  const chain: QueryChain = {
    from(table: string) {
      entry.table = table
      return chain
    },
    select(columns: string) {
      entry.columns = columns
      return chain
    },
    order(column: string, opts?: { ascending?: boolean }) {
      entry.orders.push({ column, ascending: opts?.ascending })
      return chain
    },
    gt(column: string, value: unknown) {
      entry.filters.push({ op: 'gt', column, value })
      return chain
    },
    limit(n: number) {
      entry.limit = n
      return chain
    },
    range(start: number, end: number) {
      entry.range = [start, end]
      return chain
    },
    maybeSingle() {
      recorded.push(entry)
      return Promise.resolve({ data: rowsForCursor, error: null })
    },
    // The cursor branch awaits the builder directly (thenable).
    then(resolve, reject) {
      recorded.push(entry)
      return Promise.resolve({ data: rowsForCursor, error: null }).then(resolve, reject)
    },
  }

  return chain
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => {
      const q = makeQuery()
      q.from(table)
      return q
    },
  }),
}))

vi.mock('./service-supabase', () => ({
  getServiceSupabase: () => ({
    from: (table: string) => {
      const q = makeQuery()
      q.from(table)
      return q
    },
  }),
}))

vi.mock('./tmdb', () => ({
  searchPerson: () => null,
}))

beforeEach(() => {
  recorded = []
  rowsForCursor = []
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
  vi.resetModules()
})

function hero(id: string, name: string) {
  return {
    id,
    name,
    alias: name,
    slug: name.toLowerCase().replace(/\s+/g, '-'),
    actor_name: null,
    franchise: 'MCU',
    origin_world: 'Earth-616',
    powers: [],
    weaknesses: [],
    image_url: '',
    is_locked_content: false,
  }
}

describe('getAllHeroes cursor pagination — query shape (#686)', () => {
  it('orders by id and filters with gt on the cursor', async () => {
    const { getAllHeroes } = await import('./supabase')

    await getAllHeroes({ cursor: '42', pageSize: 25 })

    expect(recorded).toHaveLength(1)
    const q = recorded[0]
    expect(q.table).toBe('heroes')
    expect(q.orders).toEqual([{ column: 'id', ascending: undefined }])
    expect(q.filters).toEqual([{ op: 'gt', column: 'id', value: '42' }])
    expect(q.limit).toBe(25)
  })

  it('does not fall back to name ordering or an offset range', async () => {
    const { getAllHeroes } = await import('./supabase')

    await getAllHeroes({ cursor: '7', pageSize: 10 })

    const q = recorded[0]
    // A regression to name ordering would show up here.
    expect(q.orders.map((o) => o.column)).toEqual(['id'])
    // Offset pagination mixed with a cursor skips/duplicates rows (#664).
    expect(q.range).toBeNull()
  })

  it('clamps pageSize to the 1000-row cap and a minimum of 1', async () => {
    const { getAllHeroes } = await import('./supabase')

    await getAllHeroes({ cursor: '1', pageSize: 5000 })
    expect(recorded[0].limit).toBe(1000)

    recorded = []
    await getAllHeroes({ cursor: '1', pageSize: 0 })
    expect(recorded[0].limit).toBe(1)
  })

  it('walks past the last id with no duplicates across pages', async () => {
    // Simulate the server returning pages keyed by id; the cursor must always be
    // the last id of the previous page so nothing is skipped or repeated.
    const all = Array.from({ length: 7 }, (_, i) => hero(String(i + 1), `Hero ${i + 1}`))
    const { getAllHeroes } = await import('./supabase')

    const seen: string[] = []
    let cursor: string | undefined
    for (let guard = 0; guard < 10 && guard < all.length; guard += 1) {
      const after = cursor ? Number(cursor) : 0
      rowsForCursor = all.filter((h) => Number(h.id) > after).slice(0, 3)
      const page = await getAllHeroes({ cursor, pageSize: 3 })
      if (page.length === 0) break
      seen.push(...page.map((h) => h.id))
      cursor = String(page[page.length - 1].id)
    }

    expect(seen).toEqual(all.map((h) => h.id))
    expect(new Set(seen).size).toBe(seen.length)
  })

  it('passes a non-numeric cursor through unchanged', async () => {
    const { getAllHeroes } = await import('./supabase')

    await getAllHeroes({
      cursor: '00000000-0000-0000-0000-000000000000',
      pageSize: 5,
    })

    expect(recorded[0].filters).toEqual([
      { op: 'gt', column: 'id', value: '00000000-0000-0000-0000-000000000000' },
    ])
  })

  it('surfaces a database error instead of returning an empty page', async () => {
    vi.resetModules()
    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        from: () => ({
          select: () => ({
            order: () => ({
              gt: () => ({
                limit: () =>
                  Promise.resolve({
                    data: null,
                    error: { message: 'relation "heroes" does not exist' },
                  }),
              }),
            }),
          }),
        }),
      }),
    }))

    const { getAllHeroes } = await import('./supabase')

    await expect(getAllHeroes({ cursor: '1', pageSize: 5 })).rejects.toThrow(
      'Failed to load heroes',
    )
  })
})
