// Oracle de la surface publique (TanStack Oracles, API `oracleProperty`) : le point
// d'entrée n'exporte que la composition. Les lois de comportement restent à approuver.
import type { Verdict } from '@tanstack/oracles'
import { differs, oracleProperty, pass } from '@tanstack/oracles'

const LAW_ID = 'bootstrap/public-exports'

oracleProperty({
  id: 'bb-bootstrap-public-exports',
  law: {
    statement: 'The public entry point exports the composition API and no business symbol.',
    authority: 'Plugin composition design, approved on 2026-12-23.',
    limits: 'Covers only the export list of src/index.ts; no behaviour is judged.',
  },
  owns: ['src/index.ts'],
  histories: { enumerated: [{ scenario: 'bootstrap' }] },
  label: () => 'entry point exports the composition API only',
  model: (): string[] => [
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
  ],
  driver: async (_plan, observe) => {
    const mod = await import('../src/core/index.js')
    observe(
      'exports',
      Object.keys(mod).sort((a, b) => a.localeCompare(b)),
    )
  },
  check: (_plan, observations, expected): Verdict => {
    const observed = observations.find((o) => o.checkpoint === 'exports')
    if (observed === undefined) {
      return {
        kind: 'violation',
        checkpoint: 'exports',
        difference: 'the export list was not observed',
        law: LAW_ID,
      }
    }
    return differs('exports', LAW_ID, observed.value, expected) ?? pass
  },
})
