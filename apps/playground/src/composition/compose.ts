import type { Policy, RepositorySettings } from '@2nm-studio/better-billing'
import { CompositionError, createBilling } from '@2nm-studio/better-billing'
import { auditor } from '@2nm-studio/better-billing/auditor'
import { payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { workflows } from '@2nm-studio/better-billing/workflows'
import { digest } from '@2nm-studio/better-billing-digest'
import { drizzleDigest } from '@2nm-studio/better-billing-digest/drizzle'
import { notes } from '@2nm-studio/better-billing-notes'
import { notchPayDemo } from '../invoicing/notchpay-demo.js'
import { clock } from './clock.js'
import { database } from './database.js'
import type { debtsRepository } from './plugins.js'
import { billFollowUp, bills, debts, drizzleDebts, outages, renewals } from './plugins.js'

/** La politique de lecture : un client lit ses factures. */
const readOwn: Policy = async ({ caller, resource }) =>
  caller.id === 'claire' || (await resource<{ recipientId: string }>()).recipientId === caller.id

const summarised = () =>
  digest({ isDown: () => outages.has('digest'), repository: { drizzle: drizzleDigest } })

const settled = () =>
  payments({
    providers: [
      manualProvider({
        currencyPolicy: { currencies: ['XAF'], mode: 'allow' },
        instructions: ({ amountMinor, currency }) => ({
          format: 'text',
          value: `Envoyez ${amountMinor} ${currency} au numéro de la caisse, puis déclarez la référence.`,
        }),
      }),
      notchPayDemo,
    ],
  })

const composeAll = (code: RepositorySettings<typeof debtsRepository> = { drizzle: drizzleDebts }) =>
  createBilling({
    advanced: { clock },
    // Claire fait tout ; le reste est refusé, sauf ce qu'une politique ouvre.
    fallback: ({ caller }) => caller.id === 'claire',
    policies: { 'bills.read': readOwn },
    database,
    plugins: [
      summarised(),
      notes(),
      bills(),
      debts(code),
      renewals(),
      settled(),
      workflows([billFollowUp]),
      auditor(),
    ],
  })

const composeWithoutNotes = () =>
  // @ts-expect-error TypeScript refuse déjà cette liste : `digest` a besoin de `notes`.
  createBilling({ database, plugins: [summarised()] })

export type Billing = ReturnType<typeof composeAll>

export type Composition =
  | { readonly billing: Billing; readonly refusal?: undefined }
  | { readonly billing?: undefined; readonly refusal: string }

export interface Removed {
  readonly drizzle: boolean
  readonly notes: boolean
}

export const compose = (removed: Removed): Composition => {
  try {
    if (removed.notes) {
      composeWithoutNotes()
    }
    return { billing: composeAll(removed.drizzle ? {} : undefined) }
  } catch (error) {
    if (error instanceof CompositionError) {
      return { refusal: error.message }
    }
    throw error
  }
}
