// L'application de la page Factures : sa propre base, avec le schéma que la bibliothèque génère.
import { createBilling } from '@2nm-studio/better-billing'
import { drizzleAdapter } from '@2nm-studio/better-billing/adapters/drizzle'
import { invoicing } from '@2nm-studio/better-billing/invoicing'
import { drizzleInvoicing } from '@2nm-studio/better-billing/invoicing/drizzle'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { clock } from '../composition/clock.js'
import { ddl } from './ddl.js'
import { memoryStorage, react, typst } from './documents.js'
import * as schema from './schema.js'

const client = new PGlite()
await client.exec(ddl)

export const billing = createBilling({
  advanced: { clock },
  database: drizzleAdapter(drizzle(client, { schema }), { provider: 'pg', schema }),
  plugins: [
    invoicing({
      colors: { primary: '#4338CA' },
      currencies: ['XAF', 'EUR'],
      defaultCurrency: 'XAF',
      defaultTaxes: { document: [], lines: ['vat'] },
      issuer: { details: { name: 'Clinique Akwa' }, ref: { id: 'akwa', type: 'company' } },
      numbering: ({ documentType, year }) => ({
        format: `${{ 'credit-note': 'AV', 'debit-note': 'ND', invoice: 'FAC', quote: 'DEV', receipt: 'REC' }[documentType]}-${year}-{sequence:4}`,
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
  ],
})
