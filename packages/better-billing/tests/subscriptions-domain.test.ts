import { describe, expect, it } from 'vitest'
import { prorate } from '../src/plugins/subscriptions/internal/domain/money.js'
import { nextEnd, statusAt } from '../src/plugins/subscriptions/internal/domain/period.js'

const monthly = { count: 1, unit: 'month' } as const

describe('period dates', () => {
  it('adds a month and keeps the day of the first period', () => {
    expect(nextEnd('2027-01-31T10:00:00.000Z', monthly, 31)).toBe('2027-02-28T10:00:00.000Z')
    expect(nextEnd('2027-02-28T10:00:00.000Z', monthly, 31)).toBe('2027-03-31T10:00:00.000Z')
  })

  it('adds days, weeks and years', () => {
    const from = '2027-01-01T00:00:00.000Z'
    expect(nextEnd(from, { count: 10, unit: 'day' }, 1)).toBe('2027-01-11T00:00:00.000Z')
    expect(nextEnd(from, { count: 2, unit: 'week' }, 1)).toBe('2027-01-15T00:00:00.000Z')
    expect(nextEnd(from, { count: 1, unit: 'year' }, 1)).toBe('2028-01-01T00:00:00.000Z')
  })

  it('says what a subscription is at an instant', () => {
    const at = new Date('2027-02-01T00:00:00Z')
    expect(statusAt(null, at)).toBe('pending')
    expect(statusAt('2027-02-02T00:00:00.000Z', at)).toBe('active')
    expect(statusAt('2027-02-01T00:00:00.000Z', at)).toBe('expired')
  })
})

describe('prorata', () => {
  const january = { from: '2027-01-01T00:00:00.000Z', to: '2027-02-01T00:00:00.000Z' }

  it('rounds down what is left of a paid amount', () => {
    expect(prorate(30_000, january, '2027-01-16T00:00:00.000Z')).toBe(15_483)
  })

  it('keeps the whole amount before the period and nothing after it', () => {
    expect(prorate(30_000, january, '2026-12-01T00:00:00.000Z')).toBe(30_000)
    expect(prorate(30_000, january, '2027-03-01T00:00:00.000Z')).toBe(0)
  })

  it('stays exact on large amounts', () => {
    const half = { from: '2027-01-01T00:00:00.000Z', to: '2027-01-03T00:00:00.000Z' }
    expect(prorate(9_007_199_254_740_991, half, '2027-01-02T00:00:00.000Z')).toBe(
      4_503_599_627_370_495,
    )
  })
})
