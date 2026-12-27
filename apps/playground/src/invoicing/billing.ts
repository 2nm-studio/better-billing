// L'application de la page Factures : sa propre base, avec le schéma que la bibliothèque génère.

import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { branding } from '@2nm-studio/better-billing/branding'
import { checkout } from '@2nm-studio/better-billing/checkout'
import { directory } from '@2nm-studio/better-billing/directory'
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { drizzleInvoicing } from '@2nm-studio/better-billing/invoicing/drizzle'
import { invoiceRemindersWorkflow } from '@2nm-studio/better-billing/invoicing/reminders'
import { notifications } from '@2nm-studio/better-billing/notifications'
import type { EngineMessage } from '@2nm-studio/better-billing/notifications/contract'
import { notificationChannel } from '@2nm-studio/better-billing/notifications/contract'
import { events as paymentEvents, payments } from '@2nm-studio/better-billing/payments'
import {
  bankTransfer,
  manualProvider,
  mobileMoneyTransfer,
} from '@2nm-studio/better-billing/payments/manual'
import { webhooks } from '@2nm-studio/better-billing/webhooks'
import { workflows } from '@2nm-studio/better-billing/workflows'
import { adminPortal } from '@2nm-studio/better-billing-admin-portal'
import { notchPayWebhook } from '@2nm-studio/better-billing-notchpay'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { clock } from '../composition/clock.js'
import { ddl } from './ddl.js'
import { memoryStorage, react, typst } from './documents.js'
import { notchPayDemo, notchPaySandbox } from './notchpay-demo.js'
import * as schema from './schema.js'

const client = new PGlite()
await client.exec(ddl)

/** La boîte d'Awa, simulée : rien ne quitte la page. */
export const outbox: EngineMessage[] = []

const email = notificationChannel.fill('email', {
  send: (message) => {
    outbox.push(message)
    return Promise.resolve({ outcome: 'sent' })
  },
})

const AWA = { emails: [{ address: 'awa@example.com' }], firstName: 'Awa', lastName: 'Ndiaye' }
const account = { country: 'CM', currencies: ['XAF', 'EUR'], holder: 'Clinique Akwa' }
const wallet = { country: 'CM', currencies: ['XAF'], holder: 'Clinique Akwa' }

/** Un secret d'essai, neuf à chaque chargement : aucun envoi ne quitte le navigateur. */
const signing = crypto.randomUUID()

export const billing = createBilling({
  // L'essai tourne dans le navigateur : son domaine est celui de la page.
  publicUrl: location.origin,
  advanced: { clock },
  database: drizzleAdapter(drizzle(client, { schema }), { provider: 'pg', schema }),
  plugins: [
    webhooks({
      receives: [notchPayWebhook(), notchPayWebhook({ id: 'notchpayDemo' })],
      secret: () => signing,
      sends: paymentEvents,
    }),
    notifications({ channels: [email], from: 'facturation@clinique.example' }),
    // Le nom et l'adresse de chaque client, comme votre base les donnerait.
    directory({
      patient: { get: () => Promise.resolve(AWA), kind: 'user', label: { fr: 'Patient' } },
      user: { get: () => Promise.resolve(AWA) },
    }),
    invoicing({
      delivery: {},
      colors: { primary: '#4338CA' },
      currencies: ['XAF', 'EUR'],
      defaultCurrency: 'XAF',
      defaultTaxes: { document: [], lines: ['vat'] },
      issuer: { details: { name: 'Clinique Akwa' }, ref: { id: 'akwa', type: 'company' } },
      numbering: ({ documentType, year }) => ({
        format: `${{ 'credit-note': 'AV', 'debit-note': 'ND', invoice: 'FAC', quote: 'DEV', receipt: 'REC', refund: 'PC' }[documentType]}-${year}-{sequence:4}`,
        sequenceId: `${documentType}-${year}`,
      }),
      paymentUrl: ({ invoiceId }) => `https://pay.example.com/${invoiceId}`,
      // La facture et le reçu avec React PDF, le devis avec Typst.
      renderers: [react, typst],
      repository: { drizzle: drizzleInvoicing },
      storage: memoryStorage,
      taxes: { vat: { label: 'TVA', rateBp: 1925 } },
      templates: { quote: { format: 'typst', value: 'quote', version: 'default-1' } },
      variables: { payment: 'Par Mobile Money ou à la caisse.', terms: 'Acompte à l’admission.' },
    }),
    workflows([invoiceRemindersWorkflow({ offsetsDays: [-3, 1, 7] })]),
    payments({
      providers: [
        manualProvider({
          methods: [
            bankTransfer({ ...account, account: 'CM21 0000 1234 5678', bank: 'UBA' }),
            bankTransfer({ ...account, account: 'CM21 0000 8765 4321', bank: 'Afriland' }),
            // Sans logo : la page montre l'icône de l'argent mobile.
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
    branding({
      brand: { logo: '/logos/clinique-akwa.svg', name: 'Clinique Akwa', primary: '#4338ca' },
    }),
    adminPortal(),
    checkout({
      page: '/paiement',
    }),
  ],
})
