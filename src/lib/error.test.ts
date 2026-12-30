import { describe, expect, it, vi } from 'vitest'
import { getSafeErrorMessage } from './error'

describe('getSafeErrorMessage', () => {
  it('returns the fallback message for any error', () => {
    expect(getSafeErrorMessage(new Error('relation "heroes" does not exist'))).toBe(
      'Something went wrong. Please try again.',
    )
  })

  it('never returns the raw error text, even when a fallback is supplied', () => {
    const raw = 'duplicate key value violates unique constraint "heroes_pkey"'
    expect(getSafeErrorMessage(raw, 'Operation failed')).not.toBe(raw)
    expect(getSafeErrorMessage(raw, 'Operation failed')).toBe('Operation failed')
  })

  it('returns the fallback when error is null or undefined', () => {
    expect(getSafeErrorMessage(null)).toBe('Something went wrong. Please try again.')
    expect(getSafeErrorMessage(undefined, 'No data')).toBe('No data')
  })

  it('keeps harmless copy that merely contains a marker as a substring (#625)', () => {
    expect(getSafeErrorMessage(new Error('boom'), 'Relationship updated')).toBe(
      'Relationship updated',
    )
    expect(getSafeErrorMessage(new Error('boom'), 'Relations re-seeded')).toBe(
      'Relations re-seeded',
    )
  })

  it('still rejects a real provider error message (#625)', () => {
    expect(getSafeErrorMessage(new Error('x'), 'relation "heroes" does not exist')).toBe(
      'Something went wrong. Please try again.',
    )
    expect(getSafeErrorMessage(new Error('x'), 'violates unique constraint')).toBe(
      'Something went wrong. Please try again.',
    )
  })

  it('logs the raw error to the console so it is not silently lost', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    getSafeErrorMessage(new Error('schema leak'))
    expect(spy).toHaveBeenCalledWith('Error suppressed from UI:', 'Error')
    spy.mockRestore()
  })
})
