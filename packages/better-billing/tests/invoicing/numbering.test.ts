import { describe, expect, it } from 'vitest'
import { dayOf, formatNumber } from '../../src/plugins/invoicing/internal/domain/numbering.js'

describe('a document number', () => {
  it('puts the rank in the format, padded when asked', () => {
    expect(formatNumber('FAC-{sequence:4}', 7)).toBe('FAC-0007')
    expect(formatNumber('R-{sequence}', 12_345)).toBe('R-12345')
    expect(formatNumber('F{sequence:2}', 1234)).toBe('F1234')
  })

  it('refuses a format without a rank', () => {
    expect(() => formatNumber('FAC-2027', 1)).toThrow(
      expect.objectContaining({ code: 'NUMBERING_INVALID' }),
    )
  })

  it('reads the day in the time zone of the company', () => {
    const instant = new Date('2026-12-31T23:30:00.000Z')

    expect(dayOf(instant, 'UTC')).toEqual({ day: '31', month: '12', year: '2026' })
    expect(dayOf(instant, 'Africa/Douala')).toEqual({ day: '01', month: '01', year: '2027' })
  })
})
