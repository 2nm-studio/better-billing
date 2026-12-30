/**
 * Tout ce que les écrans affichent, lu au nom de la personne : une liste par écran, et ce qu'elle
 * ne peut pas faire.
 */
import type { Reading, Row } from './context.js'
import { accessOf } from './rows/access.js'
import { directoryOf, namesFrom } from './rows/directory.js'
import {
  adjustmentsOf,
  invoicesOf,
  methodsOf,
  paymentsOf,
  quotesOf,
  refundsOf,
  sessionsOf,
  settlementsOf,
} from './rows/money.js'
import { journalOf, messagesOf, productsOf, runsOf, workflowsOf } from './rows/operations.js'
import { offersOf, planRow, plansOf, subscriptionsOf } from './rows/subscriptions.js'
import { webhooksOf } from './rows/webhooks.js'
import { MODULES, PERMISSIONS, SCREEN_READS } from './screens.js'

export interface Settings {
  readonly actions: Reading['actions']
  readonly billing: Reading['billing']
  /** Les écrans que l'application retire. */
  readonly hidden: readonly string[]
  readonly titles?: Reading['titles']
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
  const reading = { actions, billing, nameOf: namesFrom(people), titles: settings.titles }
  const factures = await invoicesOf(reading)
  // Le numéro d'une facture derrière son identifiant : ce que les autres écrans montrent.
  const numbers = new Map(
    factures
      .filter((row) => row.Facture !== 'Brouillon')
      .map((row) => [(row._ as { id: string }).id, String(row.Facture)]),
  )
  const byId = new Map(factures.map((row) => [(row._ as { id: string }).id, row]))
  const plans = await plansOf(reading)
  const { eventTypes, ...hooks } = await webhooksOf(reading)
  const [ledger, commerce, operations, access] = await Promise.all([
    Promise.all([
      quotesOf(reading),
      settlementsOf(reading, numbers),
      refundsOf(reading, numbers),
      paymentsOf(reading, numbers),
      adjustmentsOf(reading, byId),
      sessionsOf(reading, numbers),
      methodsOf(reading),
    ]),
    Promise.all([productsOf(reading), offersOf(reading), subscriptionsOf(reading, plans)]),
    Promise.all([
      workflowsOf(reading),
      runsOf(reading, numbers),
      journalOf(reading, numbers),
      messagesOf(reading),
    ]),
    accessOf(
      reading,
      people.map(({ ref }) => ref),
    ),
  ])
  const [devis, encaissements, remboursements, paiements, corrections, liens, moyens] = ledger
  const [catalogue, offres, abonnements] = commerce
  const [workflows, parcours, journal, messages] = operations
  // Un paiement déjà encaissé ne se rattache pas une seconde fois.
  const settled = new Set(encaissements.map((row) => (row._ as { paymentId?: string }).paymentId))
  const rows: Record<string, readonly Row[]> = {
    ...access,
    ...hooks,
    abonnements,
    catalogue,
    clients: people.map(({ row }) => row),
    corrections,
    devis,
    encaissements,
    factures,
    journal,
    liens,
    messages,
    moyens,
    offres,
    paiements: paiements.map((row) => ({
      ...row,
      Encaissé: settled.has((row._ as { id: string }).id) ? 'Oui' : 'Non',
    })),
    parcours,
    plans: plans.map(planRow),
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
      eventTypes,
      hidden: [
        ...hidden,
        // Rien à envoyer, pas d'écran d'envoi.
        ...(eventTypes.length ? [] : ['destinations', 'envois']),
        ...Object.entries(SCREEN_READS).flatMap(([screen, operation]) =>
          unread.has(operation) ? [screen] : [],
        ),
      ],
    },
    rows,
  }
}

export type Snapshot = Awaited<ReturnType<typeof snapshotOf>>
