import { describe, expect, it } from 'vitest'
import { calculate } from '../../src/plugins/invoicing/internal/domain/calculation.js'
import {
  allocateInOrder,
  allocateProRata,
} from '../../src/plugins/invoicing/internal/domain/money.js'
import { analyses, chambre, vat } from './fixtures.js'

describe('the amounts of a document', () => {
  it('applies the line discount, then the shared one, then the tax', () => {
    const result = calculate({ discount: { rateBp: 500 }, lines: [chambre, analyses] })

    expect(result.lines).toMatchObject([
      { discountMinor: 3000, grossMinor: 30_000, netMinor: 25_650, sharedDiscountMinor: 1350 },
      { discountMinor: 0, grossMinor: 10_000, netMinor: 9500, sharedDiscountMinor: 500 },
    ])
    expect(result.lines.map((line) => [line.taxMinor, line.totalMinor])).toEqual([
      [4938, 30_588],
      [1829, 11_329],
    ])
    expect(result).toMatchObject({
      discountMinor: 4850,
      grossMinor: 40_000,
      netMinor: 35_150,
      taxMinor: 6767,
      totalMinor: 41_917,
    })
  })

  it('taxes only the share of the discount that touches a taxed line', () => {
    const result = calculate({
      discount: { amountMinor: 4000 },
      lines: [
        { description: 'Chambre', quantity: 1, taxes: [vat], unitAmountMinor: 30_000 },
        { description: 'Médicaments', quantity: 1, taxes: [], unitAmountMinor: 10_000 },
      ],
    })

    expect(result.lines.map((line) => [line.sharedDiscountMinor, line.taxMinor])).toEqual([
      [3000, 5198],
      [1000, 0],
    ])
  })

  it('computes a tax of the whole document once, then spreads it', () => {
    const result = calculate({
      lines: [
        { description: 'A', quantity: 1, taxes: [], unitAmountMinor: 1 },
        { description: 'B', quantity: 1, taxes: [], unitAmountMinor: 1 },
        { description: 'C', quantity: 1, taxes: [], unitAmountMinor: 1 },
      ],
      taxes: [{ code: 'levy', label: 'Taxe', rateBp: 3333 }],
    })

    expect(result.taxMinor).toBe(1)
    expect(result.lines.map((line) => line.taxMinor)).toEqual([1, 0, 0])
  })

  it('refuses a discount larger than what it reduces', () => {
    expect(() =>
      calculate({ lines: [{ ...analyses, discount: { amountMinor: 10_001 } }] }),
    ).toThrow(expect.objectContaining({ code: 'DISCOUNT_TOO_LARGE' }))
    expect(() => calculate({ discount: { amountMinor: 10_001 }, lines: [analyses] })).toThrow(
      expect.objectContaining({ code: 'DISCOUNT_TOO_LARGE' }),
    )
  })

  it('refuses an amount that cannot be written exactly', () => {
    expect(() =>
      calculate({
        lines: [
          { description: 'A', quantity: 2, taxes: [], unitAmountMinor: Number.MAX_SAFE_INTEGER },
        ],
      }),
    ).toThrow(expect.objectContaining({ code: 'AMOUNT_TOO_LARGE' }))
  })
})

describe('splitting an amount', () => {
  it('loses nothing pro rata: the rest goes to the largest remainders', () => {
    expect(allocateProRata(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(allocateProRata(10, [1, 2])).toEqual([3, 7])
    expect(allocateProRata(0, [0, 0])).toEqual([0, 0])
  })

  it('fills in order', () => {
    expect(allocateInOrder(20_000, [30_588, 11_329])).toEqual([20_000, 0])
    expect(allocateInOrder(35_000, [30_588, 11_329])).toEqual([30_588, 4412])
  })
})
