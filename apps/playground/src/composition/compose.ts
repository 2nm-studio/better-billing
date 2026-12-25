import type { Policy } from '@2nm-studio/better-billing'
import { createBilling } from '@2nm-studio/better-billing'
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

export const compose = () =>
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
      debts({ drizzle: drizzleDebts }),
      renewals(),
      settled(),
      workflows([billFollowUp]),
      auditor(),
    ],
  })

export type Billing = ReturnType<typeof compose>
