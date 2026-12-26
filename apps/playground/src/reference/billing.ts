// La même sorte d'application, côté serveur, pour sa référence d'API. Aucune donnée n'y est lue.
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { asyncapi } from '@2nm-studio/better-billing/asyncapi'
import { catalog } from '@2nm-studio/better-billing/catalog'
import { checkout } from '@2nm-studio/better-billing/checkout'
import { entitlements } from '@2nm-studio/better-billing/entitlements'
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { drizzleInvoicing } from '@2nm-studio/better-billing/invoicing/drizzle'
import { notifications } from '@2nm-studio/better-billing/notifications'
import { openapi } from '@2nm-studio/better-billing/openapi'
import { payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { reference } from '@2nm-studio/better-billing/reference'
import { subscriptions } from '@2nm-studio/better-billing/subscriptions'
import { webhooks } from '@2nm-studio/better-billing/webhooks'
import { workflows } from '@2nm-studio/better-billing/workflows'
import { notchPayProvider, notchPayWebhook } from '@2nm-studio/better-billing-notchpay'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import * as invoicingTables from '../invoicing/schema.js'
import * as productTables from '../subscriptions/schema.js'

// Chaque essai du playground a son schéma : la référence réunit les deux.
const schema = { ...productTables, ...invoicingTables }

export const billing = createBilling({
  publicUrl: 'http://127.0.0.1:6050',
  // Sur le poste du développeur : la référence est ouverte à qui le lance.
  authorize: () => true,
  database: drizzleAdapter(drizzle(new PGlite(), { schema }), { provider: 'pg', schema }),
  plugins: [
    notifications({ channels: [] }),
    invoicing({
      currencies: ['XAF'],
      defaultCurrency: 'XAF',
      issuer: { details: { name: 'Clinique Akwa' }, ref: { id: 'akwa', type: 'company' } },
      repository: { drizzle: drizzleInvoicing },
    }),
    workflows([]),
    payments({
      providers: [
        manualProvider(),
        // Clés factices : la référence ne reçoit aucun appel.
        notchPayProvider({ publicKey: 'pk_test_demo', webhookHashKey: 'demo' }),
      ],
    }),
    webhooks({ receives: [notchPayWebhook()] }),
    checkout({ page: '/paiement' }),
    catalog(),
    subscriptions(),
    entitlements(),
    openapi({ title: 'Clinique Akwa' }),
    asyncapi({ title: 'Clinique Akwa' }),
    reference(),
  ],
})

export const answer = (request: Request) =>
  billing.$handler(request, { caller: { id: 'developpeur', type: 'user' } })
