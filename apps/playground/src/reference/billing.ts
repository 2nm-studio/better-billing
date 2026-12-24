// La même sorte d'application, côté serveur, pour sa référence d'API. Aucune donnée n'y est lue.
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { asyncapi } from '@2nm-studio/better-billing/asyncapi'
import { checkout } from '@2nm-studio/better-billing/checkout'
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { drizzleInvoicing } from '@2nm-studio/better-billing/invoicing/drizzle'
import { notifications } from '@2nm-studio/better-billing/notifications'
import { openapi } from '@2nm-studio/better-billing/openapi'
import { payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { reference } from '@2nm-studio/better-billing/reference'
import { workflows } from '@2nm-studio/better-billing/workflows'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import * as schema from '../invoicing/schema.js'

const billing = createBilling({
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
    payments({ providers: [manualProvider(), manualProvider({ checkout: false, id: 'counter' })] }),
    checkout({ url: 'http://127.0.0.1:6050/paiement' }),
    openapi({ title: 'Clinique Akwa' }),
    asyncapi({ title: 'Clinique Akwa' }),
    reference(),
  ],
})

export const answer = (request: Request) =>
  billing.$handler(request, { caller: { id: 'developpeur', type: 'user' } })
