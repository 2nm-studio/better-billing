import { describe, expect, it } from 'vitest'
import * as billing from '../src/core/index.js'

describe('@2nm-studio/better-billing — entry point', () => {
  it('exposes the composition API only', () => {
    expect(Object.keys(billing).sort((a, b) => a.localeCompare(b))).toEqual([
      'AccessError',
      'BillingError',
      'CompositionError',
      'contract',
      'createBilling',
      'DatabaseError',
      'definePlugin',
      'field',
      'isUniqueViolation',
      'NO_RESOURCE',
      'on',
      'publicFiles',
      'staticFile',
      'ValidationError',
    ])
  })
})
