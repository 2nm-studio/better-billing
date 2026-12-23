// Oracle de bootstrap (TanStack Oracles, API `oracleProperty`) : vérifie la loi
// « le point d'entrée public n'exporte aucun symbole métier ». Placeholder à
// remplacer par la première vraie loi lorsqu'une capacité est livrée.
import type { Verdict } from '@tanstack/oracles'
import { differs, oracleProperty, pass } from '@tanstack/oracles'

const LAW_ID = 'bootstrap/public-exports'

oracleProperty({
  id: 'bb-bootstrap-public-exports',
  law: {
    statement: 'The public entry point exports no business symbol during bootstrap.',
    authority: 'Bootstrap decision, Better Billing repository, 2026-12-20.',
    limits: 'Covers only the export list of src/index.ts; no behaviour is judged.',
  },
  owns: ['src/index.ts'],
  histories: { enumerated: [{ scenario: 'bootstrap' }] },
  label: () => 'bootstrap entry point exports nothing',
  model: (): string[] => [],
  driver: async (_plan, observe) => {
    const mod = await import('../src/index.js')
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
