// L'application de la démonstration, côté serveur, comme dans un vrai backend : un seul
// `createBilling`, tous les plugins, une base gardée sur le disque.

import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { auditor } from '@2nm-studio/better-billing/auditor'
import { branding } from '@2nm-studio/better-billing/branding'
import { catalog } from '@2nm-studio/better-billing/catalog'
import { checkoutPortal } from '@2nm-studio/better-billing/checkout-portal'
import { directory } from '@2nm-studio/better-billing/directory'
import { entitlements } from '@2nm-studio/better-billing/entitlements'
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { drizzleInvoicing } from '@2nm-studio/better-billing/invoicing/drizzle'
import { invoiceRemindersWorkflow } from '@2nm-studio/better-billing/invoicing/reminders'
import { notifications } from '@2nm-studio/better-billing/notifications'
import { notificationChannel } from '@2nm-studio/better-billing/notifications/contract'
import { events as paymentEvents, payments } from '@2nm-studio/better-billing/payments'
import {
  bankTransfer,
  manualProvider,
  mobileMoneyTransfer,
} from '@2nm-studio/better-billing/payments/manual'
import { subscriptions } from '@2nm-studio/better-billing/subscriptions'
import { trialRemindersWorkflow } from '@2nm-studio/better-billing/subscriptions/reminders'
import { webhooks } from '@2nm-studio/better-billing/webhooks'
import { workflows } from '@2nm-studio/better-billing/workflows'
import { adminPortal } from '@2nm-studio/better-billing-admin-portal'
import {
  reactRenderer,
  reactTemplates,
} from '@2nm-studio/better-billing-invoicing-templates/react-pdf'
import { typstRenderer, typstTemplates } from '@2nm-studio/better-billing-invoicing-templates/typst'
import { notchPayWebhook } from '@2nm-studio/better-billing-notchpay'
import { drizzle } from 'drizzle-orm/pglite'
import { clock } from '../admin/clock.js'
import { company, patient, staff } from '../admin/people.js'
import * as schema from '../admin/schema.js'
import { notchPayDemo, notchPaySandbox } from '../invoicing/notchpay-demo.js'
import { database, diskStorage, readJson, writeJson } from './store.js'

export interface Sent {
  readonly attachment?: string | undefined
  readonly key: string
  readonly subject: string
  readonly to: string
}

/** Les e-mails partis. Rien ne quitte votre poste : ils sont seulement notés. */
export const outbox = (): Sent[] => readJson<Sent[]>('outbox.json', [])

/** La messagerie simulée : l'écran choisit si elle marche. */
export type Mailer = 'down' | 'refuses' | 'up'

export const mailer = (): Mailer => readJson<Mailer>('mailer.json', 'up')

const email = notificationChannel.fill('email', {
  send: ({ attachments, content, key, to }) => {
    if (mailer() === 'down') {
      return Promise.reject(new Error('503 Service Unavailable'))
    }
    if (mailer() === 'refuses') {
      return Promise.resolve({ outcome: 'rejected', reason: 'adresse inconnue' })
    }
    const sent = { attachment: attachments?.[0]?.name, key, subject: content.subject, to }
    writeJson('outbox.json', [sent, ...outbox()].slice(0, 100))
    return Promise.resolve({ outcome: 'sent' })
  },
})

const account = { country: 'CM', currencies: ['XAF', 'EUR'], holder: 'Clinique Akwa' }
const wallet = { country: 'CM', currencies: ['XAF'], holder: 'Clinique Akwa' }

const signing = crypto.randomUUID()

export const billing = createBilling({
  publicUrl: 'http://localhost:6050',
  advanced: { clock },
  database: drizzleAdapter(drizzle(database, { schema }), { provider: 'pg', schema }),
  plugins: [
    webhooks({
      // En développement seulement : la destination de la démonstration est sur ce poste.
      allowInsecureUrls: true,
      receives: [notchPayWebhook(), notchPayWebhook({ id: 'notchpayDemo' })],
      secret: () => signing,
      sends: paymentEvents,
    }),
    notifications({ channels: [email], from: 'facturation@clinique.example' }),
    directory({ company, patient, user: staff }),
    invoicing({
      // La facture et le reçu partent par e-mail avec leur PDF.
      delivery: {},
      currencies: ['XAF', 'EUR'],
      defaultCurrency: 'XAF',
      defaultTaxes: { document: [], lines: ['vat'] },
      issuer: { details: { name: 'Clinique Akwa' }, ref: { id: 'akwa', type: 'company' } },
      // La facture et le reçu avec React PDF, le devis avec Typst.
      renderers: [reactRenderer(), typstRenderer()],
      templates: {
        invoice: reactTemplates.orion,
        quote: typstTemplates.onyx,
        receipt: typstTemplates.citrine,
      },
      // Le lien de paiement écrit sur les factures : votre application ouvre la session.
      paymentUrl: ({ invoiceId }) => `http://localhost:6050/payer/${invoiceId}`,
      variables: { payment: 'Par Mobile Money ou à la caisse.', terms: 'Acompte à l’admission.' },
      repository: { drizzle: drizzleInvoicing },
      storage: diskStorage,
      taxes: { vat: { label: 'TVA', rateBp: 1925 } },
    }),
    workflows([
      invoiceRemindersWorkflow({ offsetsDays: [-3, 1, 7] }),
      trialRemindersWorkflow({ offsetsDays: [-7, -3, 0], to: () => 'cabinet@example.com' }),
    ]),
    payments({
      providers: [
        manualProvider({
          methods: [
            bankTransfer({ ...account, account: 'CM21 0000 1234 5678', bank: 'UBA' }),
            bankTransfer({ ...account, account: 'CM21 0000 8765 4321', bank: 'Afriland' }),
            mobileMoneyTransfer({
              ...wallet,
              operator: 'Express Union Mobile',
              phone: '6 55 00 00 00',
            }),
            mobileMoneyTransfer({
              ...wallet,
              label: 'Envoi MTN MoMo',
              logo: '/logos/mtn-momo.png',
              operator: 'MTN MoMo',
              phone: '6 70 00 00 00',
            }),
            mobileMoneyTransfer({
              ...wallet,
              label: 'Envoi Orange Money',
              logo: '/logos/orange-money.png',
              operator: 'Orange Money',
              phone: '6 90 00 00 00',
            }),
          ],
        }),
        notchPayDemo,
        notchPaySandbox,
      ],
    }),
    catalog({ fallbackLocale: 'fr' }),
    subscriptions(),
    entitlements(),
    auditor(),
    branding({
      brand: { logo: '/logos/clinique-akwa.svg', name: 'Clinique Akwa', primary: '#4338ca' },
    }),
    adminPortal(),
    // Sans `page` : Billing sert sa propre page de paiement, sous son adresse.
    checkoutPortal(),
  ],
})
