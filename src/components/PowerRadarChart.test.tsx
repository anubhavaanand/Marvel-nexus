import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PowerRadarChart from './PowerRadarChart'

describe('PowerRadarChart', () => {
  it('does not invent a score for an unrated power', () => {
    // #614: an unknown power must not be given a hash-derived value.
    const html = renderToStaticMarkup(<PowerRadarChart powers={['Time Travel']} />)
    expect(html).toContain('No rated powers for this hero')
    expect(html).not.toContain('Power radar chart: Time Travel')
  })

  it('still plots a rated power', () => {
    const html = renderToStaticMarkup(<PowerRadarChart powers={['Flight']} />)
    expect(html).toContain('Power radar chart: Flight 80')
  })
})
