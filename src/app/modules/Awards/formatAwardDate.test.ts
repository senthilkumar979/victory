import { describe, expect, it } from 'vitest'

import { formatAwardDateDisplay } from './formatAwardDate'

describe('formatAwardDateDisplay', () => {
  it('formats an ISO instant as an IST calendar date', () => {
    expect(formatAwardDateDisplay('  2026-01-15T18:30:00.000Z  ')).toBe(
      'Jan 16, 2026',
    )
  })

  it('keeps an unparseable value and replaces a blank value', () => {
    expect(formatAwardDateDisplay('not-a-date')).toBe('not-a-date')
    expect(formatAwardDateDisplay('   ')).toBe('—')
    expect(formatAwardDateDisplay('')).toBe('—')
  })
})
