import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import JsonLd from './JsonLd'

describe('JsonLd', () => {
  it('renders a ld+json script tag', () => {
    const html = renderToStaticMarkup(<JsonLd data={{ '@type': 'Person', name: 'Iron Man' }} />)
    expect(html).toContain('application/ld+json')
    expect(html).toContain('Iron Man')
  })

  it('escapes a closing script tag in a string value', () => {
    const html = renderToStaticMarkup(<JsonLd data={{ name: '</script><img src=x>' }} />)
    expect(html).not.toContain('</script><img')
    expect(html).toContain('\\u003c/script>')
  })
})
