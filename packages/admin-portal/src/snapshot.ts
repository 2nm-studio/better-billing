/**
 * Tout ce que les écrans affichent, lu au nom de la personne : une liste par écran, et ce qu'elle
 * ne peut pas faire.
 */
import type { Reading, Row } from './context.js'
import { directoryOf, namesFrom } from './rows/directory.js'
import { invoicesOf, paymentsOf, quotesOf, refundsOf, settlementsOf } from './rows/money.js'
import { journalOf, messagesOf, productsOf, runsOf, workflowsOf } from './rows/operations.js'
import { MODULES, PERMISSIONS, SCREEN_READS } from './screens.js'

export interface Settings {
  readonly actions: Reading['actions']
  readonly billing: Reading['billing']
  /** Les écrans que l'application retire. */
  readonly hidden: readonly string[]
}

const refused = async (
  { actions, billing }: Settings,
  operations: readonly string[],
): Promise<ReadonlySet<string>> => {
  const known = operations.filter((operation) => actions.has(operation))
  const answers = await billing.can(
    known.map((operation) => ({ action: actions.get(operation) ?? '' })),
  )
  return new Set([
    ...operations.filter((operation) => !actions.has(operation)),
    ...known.filter((_, index) => answers[index] === 'no'),
  ])
}

export const snapshotOf = async (settings: Settings) => {
  const { actions, billing, hidden } = settings
  const people = await directoryOf(settings)
  const reading = { actions, billing, nameOf: namesFrom(people) }
  const factures = await invoicesOf(reading)
  // Le numéro d'une facture derrière son identifiant : ce que les autres écrans montrent.
  const numbers = new Map(
    factures.map((row) => [(row['_'] as { id: string }).id, String(row['Facture'])]),
  )
  const [
    devis,
    encaissements,
    remboursements,
    paiements,
    catalogue,
    workflows,
    parcours,
    journal,
    messages,
  ] = await Promise.all([
    quotesOf(reading),
    settlementsOf(reading, numbers),
    refundsOf(reading, numbers),
    paymentsOf(reading, numbers),
    productsOf(reading),
    workflowsOf(reading),
    runsOf(reading, numbers),
    journalOf(reading),
    messagesOf(reading),
  ])
  const rows: Record<string, readonly Row[]> = {
    catalogue,
    clients: people.map(({ row }) => row),
    devis,
    encaissements,
    factures,
    journal,
    messages,
    paiements,
    parcours,
    remboursements,
    workflows,
  }

  const installed = new Set([...actions.keys()].map((operation) => operation.split('.')[0]))
  const [denied, unread] = await Promise.all([
    refused(settings, PERMISSIONS),
    refused(settings, Object.values(SCREEN_READS)),
  ])
  return {
    host: {
      absent: MODULES.filter((module) => !installed.has(module)),
      denied: [...denied],
      hidden: [
        ...hidden,
        ...Object.entries(SCREEN_READS).flatMap(([screen, operation]) =>
          unread.has(operation) ? [screen] : [],
        ),
      ],
    },
    rows,
  }
}

export type Snapshot = Awaited<ReturnType<typeof snapshotOf>>
