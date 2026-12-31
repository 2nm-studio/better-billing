// Vérification de compatibilité de @amiceli/vitest-cucumber avec Vitest 5 (un scénario nominal).
import { resolve } from 'node:path'
import { describeFeature, loadFeature } from '@amiceli/vitest-cucumber'
import { expect } from 'vitest'
import * as billing from '../src/core/index.js'

const feature = await loadFeature(resolve(import.meta.dirname, 'features/bootstrap.feature'))

describeFeature(feature, ({ Scenario }) => {
  Scenario('The public entry point exposes the composition API', ({ Given, When, Then }) => {
    let loaded: Record<string, unknown> | undefined

    Given('the public entry point of better-billing', () => {
      expect(billing).toBeDefined()
    })
    When('it is imported', () => {
      loaded = billing
    })
    Then('it exports the composition API only', () => {
      expect(Object.keys(loaded ?? {}).sort((a, b) => a.localeCompare(b))).toEqual([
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
})
