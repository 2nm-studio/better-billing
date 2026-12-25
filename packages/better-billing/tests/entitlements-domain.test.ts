import { describe, expect, it } from 'vitest'
import {
  limitOf,
  remainingOf,
  take,
} from '../src/plugins/entitlements/internal/domain/allowance.js'
import { partOf, windowAt } from '../src/plugins/entitlements/internal/domain/window.js'

const whole = { length: 1, overlap: 1 }

describe('the three allocations', () => {
  it.each([
    ['per-seat', 10],
    ['per-seat-pooled', 50],
    ['per-customer', 10],
  ] as const)('%s on five seats gives a limit of %i', (allocation, expected) => {
    expect(limitOf({ allocation, part: whole, seats: 5, value: 10 })).toBe(expected)
  })
})

describe('windows', () => {
  const january = '2027-01-01T00:00:00.000Z'
  const february = '2027-02-01T00:00:00.000Z'

  it('resets every month from the start of the term', () => {
    expect(windowAt(january, 'month', '2027-02-10T00:00:00.000Z', null)).toEqual({
      end: '2027-03-01T00:00:00.000Z',
      start: february,
    })
  })

  it('is the whole grant without a reset', () => {
    expect(windowAt(january, null, '2027-01-10T00:00:00.000Z', february)).toEqual({
      end: february,
      start: january,
    })
  })

  it('counts a window already begun for what is left of it', () => {
    const window = { end: february, start: january }
    const part = partOf(window, { endsAt: february, startsAt: '2027-01-31T00:00:00.000Z' })
    expect(limitOf({ allocation: 'per-seat-pooled', part, seats: 10, value: 20_000 })).toBe(6451)
  })
})

const bucket = (
  key: string,
  limit: number,
  used: number,
  expiresAt: string | null,
  allocation: 'per-customer' | 'per-seat' | 'per-seat-pooled' = 'per-customer',
) => ({ allocation, expiresAt, key, limit, price: null, used })

describe('taking', () => {
  it('starts with what expires first, then the narrowest allocation', () => {
    const buckets = [
      bucket('top-up', 100, 0, null),
      bucket('fixed', 10, 0, '2027-02-01'),
      bucket('own', 10, 4, '2027-02-01', 'per-seat'),
    ]
    expect(take(buckets, 20)).toEqual([
      { amount: 6, key: 'own', over: 0 },
      { amount: 10, key: 'fixed', over: 0 },
      { amount: 4, key: 'top-up', over: 0 },
    ])
  })

  it('refuses more than what is left and never counts a negative rest', () => {
    const buckets = [bucket('lowered', 1, 5, null), bucket('open', 3, 0, null)]
    expect(remainingOf(buckets)).toBe(3)
    expect(take(buckets, 4)).toBeNull()
  })
})
