import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import {
  HeroCardSkeleton,
  HeroGridSkeleton,
  HeroProfileSkeleton,
  Skeleton,
  TimelineSkeleton,
} from './Skeleton'

// #684: the jsdom Vitest project had zero tests — this is the first component
// test in it. The skeleton components are the least entangled in the tree (no
// data, no router), so they anchor the harness before the data-bound ones.

describe('Skeleton', () => {
  it('renders an aria-hidden placeholder', () => {
    const { container } = render(<Skeleton />)
    const el = container.firstElementChild as HTMLElement

    expect(el.getAttribute('aria-hidden')).toBe('true')
  })

  it('applies the animate-pulse base and the requested variant class', () => {
    const { container } = render(<Skeleton variant="avatar" className="h-12 w-12" />)
    const el = container.firstElementChild as HTMLElement

    expect(el.className).toContain('animate-pulse')
    expect(el.className).toContain('rounded-full')
    expect(el.className).toContain('h-12')
  })
})

describe('HeroCardSkeleton', () => {
  it('renders a hero-card shell', () => {
    const { container } = render(<HeroCardSkeleton />)

    expect(container.querySelector('.hero-card')).not.toBeNull()
  })
})

describe('HeroGridSkeleton', () => {
  it('renders the requested number of cards', () => {
    const { container } = render(<HeroGridSkeleton count={3} />)

    expect(container.querySelectorAll('.hero-card')).toHaveLength(3)
  })

  it('defaults to eight cards', () => {
    const { container } = render(<HeroGridSkeleton />)

    expect(container.querySelectorAll('.hero-card')).toHaveLength(8)
  })
})

describe('HeroProfileSkeleton', () => {
  it('renders a profile placeholder', () => {
    const { container } = render(<HeroProfileSkeleton />)

    expect(container.firstElementChild).not.toBeNull()
  })
})

describe('TimelineSkeleton', () => {
  it('renders one item per count', () => {
    const { container } = render(<TimelineSkeleton count={2} />)

    // Each item owns a skeleton image block.
    expect(container.querySelectorAll('.skeleton')).toHaveLength(2)
  })
})
