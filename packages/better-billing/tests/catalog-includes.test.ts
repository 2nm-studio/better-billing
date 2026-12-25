import { describe, expect, it } from 'vitest'
import type { Allocation, FeatureType } from '../src/plugins/catalog/contract/index.js'
import { includeProduct } from '../src/plugins/catalog/contract/index.js'

const VALUES = { boolean: true, capacity: 10, consumable: 10, value: '4 h' } as const

const include = (type: FeatureType, allocation: Allocation) => () =>
  includeProduct(
    { features: [{ key: 'feature', type }], key: 'product', status: 'published' },
    { includes: { feature: { allocation, value: VALUES[type] } }, key: 'product' },
    true,
  )

/** Les douze cases de la page des droits : un type de feature et une répartition. */
describe('what a plan with seats may give', () => {
  it.each([
    ['boolean', 'per-seat'],
    ['boolean', 'per-customer'],
    ['value', 'per-seat'],
    ['value', 'per-customer'],
    ['capacity', 'per-seat'],
    ['capacity', 'per-seat-pooled'],
    ['capacity', 'per-customer'],
    ['consumable', 'per-seat'],
    ['consumable', 'per-seat-pooled'],
    ['consumable', 'per-customer'],
  ] as const)('gives a %s %s', (type, allocation) => {
    expect(include(type, allocation)()).toMatchObject({
      includes: { feature: { allocation, type } },
    })
  })

  it.each(['boolean', 'value'] as const)('refuses a pooled %s', (type) => {
    expect(include(type, 'per-seat-pooled')).toThrow(
      expect.objectContaining({ code: 'ALLOCATION_NOT_ALLOWED' }),
    )
  })
})
