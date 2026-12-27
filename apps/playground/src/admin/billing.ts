// L'application du portail d'administration de la démonstration, côté serveur : tous les
// plugins, et une base en mémoire qui repart à chaque démarrage.

import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { auditor } from '@2nm-studio/better-billing/auditor'
import { branding } from '@2nm-studio/better-billing/branding'
import { catalog } from '@2nm-studio/better-billing/catalog'
import { checkout } from '@2nm-studio/better-billing/checkout'
import { directory } from '@2nm-studio/better-billing/directory'
import { entitlements } from '@2nm-studio/better-billing/entitlements'
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { drizzleInvoicing } from '@2nm-studio/better-billing/invoicing/drizzle'
import { invoiceRemindersWorkflow } from '@2nm-studio/better-billing/invoicing/reminders'
import { notifications } from '@2nm-studio/better-billing/notifications'
import { notificationChannel } from '@2nm-studio/better-billing/notifications/contract'
import { events as paymentEvents, payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { subscriptions } from '@2nm-studio/better-billing/subscriptions'
import { webhooks } from '@2nm-studio/better-billing/webhooks'
import { workflows } from '@2nm-studio/better-billing/workflows'
import { adminPortal } from '@2nm-studio/better-billing-admin-portal'
import { reactRenderer } from '@2nm-studio/better-billing-invoicing-templates/react-pdf'
import { notchPayWebhook } from '@2nm-studio/better-billing-notchpay'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { memoryStorage } from '../invoicing/documents.js'
import { clock } from './clock.js'
import { ddl } from './ddl.js'
import { patient, staff } from './people.js'
import * as schema from './schema.js'

const client = new PGlite()
await client.exec(ddl)

// Rien ne part : la démonstration n'a pas de boîte d'envoi.
const email = notificationChannel.fill('email', {
  send: () => Promise.resolve({ outcome: 'sent' }),
})

const signing = crypto.randomUUID()

export const billing = createBilling({
  publicUrl: 'http://127.0.0.1:6050',
  advanced: { clock },
  database: drizzleAdapter(drizzle(client, { schema }), { provider: 'pg', schema }),
  plugins: [
    webhooks({ receives: [notchPayWebhook()], secret: () => signing, sends: paymentEvents }),
    notifications({ channels: [email], from: 'facturation@clinique.example' }),
    directory({ patient, user: staff }),
    invoicing({
      currencies: ['XAF', 'EUR'],
      defaultCurrency: 'XAF',
      defaultTaxes: { document: [], lines: ['vat'] },
      issuer: { details: { name: 'Clinique Akwa' }, ref: { id: 'akwa', type: 'company' } },
      renderers: [reactRenderer()],
      repository: { drizzle: drizzleInvoicing },
      storage: memoryStorage,
      taxes: { vat: { label: 'TVA', rateBp: 1925 } },
    }),
    workflows([invoiceRemindersWorkflow({ offsetsDays: [-3, 1, 7] })]),
    payments({ providers: [manualProvider()] }),
    catalog({ fallbackLocale: 'fr' }),
    subscriptions(),
    entitlements(),
    auditor(),
    branding({
      brand: { logo: '/logos/clinique-akwa.svg', name: 'Clinique Akwa', primary: '#4338ca' },
    }),
    adminPortal(),
    checkout({ page: '/paiement' }),
  ],
})
