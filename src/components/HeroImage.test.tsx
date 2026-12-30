import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import HeroImage from './HeroImage'

// #684: second component test for the jsdom project. HeroImage is the shared
// image primitive every card uses; the placeholder branch (#426) is testable
// without touching next/image.

vi.mock('next/image', () => ({
  default: (props: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={props.src} alt={props.alt} />
  ),
}))

vi.mock('./HeroImageErrorHandler', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

describe('HeroImage', () => {
  it('renders the placeholder for a missing image url', () => {
    render(<HeroImage imageUrl={null} alias="Iron Man" />)

    // Initials are the first letter of each word, capped at two.
    expect(screen.getByText('IM')).toBeDefined()
  })

  it('falls back to the alias initial for a blank url', () => {
    render(<HeroImage imageUrl="" alias="Thor" />)

    expect(screen.getByText('T')).toBeDefined()
  })

  it('renders the image when a url is present', () => {
    render(<HeroImage imageUrl="https://image.tmdb.org/t/p/w500/x.jpg" alias="Iron Man" />)

    const img = screen.getByRole('img')
    expect(img.getAttribute('alt')).toBe('Iron Man')
    expect(img.getAttribute('src')).toContain('image.tmdb.org')
  })

  it('passes the alias as alt so the image is not announced as decorative', () => {
    render(<HeroImage imageUrl="https://image.tmdb.org/t/p/w500/x.jpg" alias="Captain America" />)

    expect(screen.getByAltText('Captain America')).toBeDefined()
  })
})
