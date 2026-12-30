import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import ErrorPage from './error'

describe('Error boundary', () => {
  it('uses the server digest as the reference id', () => {
    const err = Object.assign(new Error('boom'), { digest: 'abc12345' })
    const html = renderToStaticMarkup(<ErrorPage error={err} reset={() => {}} />)
    expect(html).toContain('abc12345')
  })

  it('renders a placeholder before a client id exists', () => {
    const html = renderToStaticMarkup(<ErrorPage error={new Error('boom')} reset={() => {}} />)
    expect(html).toContain('Reference: —')
  })
})
