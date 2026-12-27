/** La cible que chaque action des plugins fournis déclare. */
import { describe, expect, it } from 'vitest'
import { catalog } from '../src/plugins/catalog/index.js'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { entitlements } from '../src/plugins/entitlements/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import { workflows } from '../src/plugins/workflows/index.js'
import { suiteOptions } from './invoicing-db/options.js'

const plugins = [
  catalog(),
  checkoutPortal({ page: '/pay', publicUrl: 'https://pay.example.com' }),
  entitlements(),
  notifications({ channels: [] }),
  subscriptions(),
  workflows([]),
  ...suiteOptions.plugins,
]

/** Elles créent l'objet : rien dans l'entrée ne le désigne encore. */
const CREATIONS = [
  'invoicing.createDraft',
  'invoicing.createQuoteDraft',
  'subscriptions.createPlan',
  'subscriptions.subscribe',
]

describe('targets', () => {
  it('are declared by every command that receives the object it acts on', () => {
    const missing = plugins.flatMap((plugin) =>
      Object.entries(plugin.commands)
        .filter(([, command]) => !command.target)
        .map(([name]) => `${plugin.contract.id}.${name}`),
    )

    expect(missing.sort()).toEqual(CREATIONS)
  })

  it('are declared by the functions of the manual provider', () => {
    const { commands } = manualProvider()

    expect(Object.values(commands).filter((command) => !command.target)).toEqual([])
  })
})
