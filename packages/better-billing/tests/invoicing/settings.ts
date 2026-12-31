import { directory } from '../../src/plugins/directory/index.js'
import type { InvoicingOptions } from '../../src/plugins/invoicing/index.js'
import { drizzleInvoicing } from '../../src/plugins/invoicing/repository/drizzle/index.js'

export const clinic = {
  details: { name: 'Clinique Akwa', taxId: 'M0123456789' },
  ref: { id: 'akwa', type: 'company' },
}
export const awa = { id: 'p-42', type: 'patient' }

export const settings: InvoicingOptions = {
  repository: { drizzle: drizzleInvoicing },
  currencies: ['XAF', 'EUR'],
  defaultCurrency: 'XAF',
  defaultTaxes: { document: [], lines: ['vat'] },
  issuer: clinic,
  numbering: ({ day, documentType, month, year }) => {
    if (documentType === 'receipt') {
      return { format: 'REC-{sequence:4}', sequenceId: documentType }
    }
    if (documentType === 'quote') {
      return { format: 'DEV-{sequence:4}', sequenceId: documentType }
    }
    if (documentType === 'refund') {
      return { format: 'PC-{sequence:4}', sequenceId: documentType }
    }
    if (documentType !== 'invoice') {
      return {
        format: documentType === 'credit-note' ? 'AV-{sequence:4}' : 'ND-{sequence:4}',
        sequenceId: documentType,
      }
    }
    return { format: `FAC-${year}${month}${day}-{sequence:4}`, sequenceId: `invoice-${year}` }
  },
  taxes: { vat: { label: 'TVA', rateBp: 1925 } },
  timeZone: 'Africa/Douala',
}

export const stay = {
  discount: { rateBp: 500 },
  lines: [
    {
      description: 'Chambre, nuit',
      discount: { rateBp: 1000 },
      quantity: 2,
      unitAmountMinor: 15_000,
    },
    { description: 'Analyses', quantity: 1, unitAmountMinor: 10_000 },
  ],
  recipient: { ref: awa },
}

/** L'annuaire des essais : il ne connaît qu'Awa. */
export const contacts = () =>
  directory({
    patient: {
      get: (id) => Promise.resolve(id === 'p-42' ? { name: 'Awa' } : null),
      kind: 'user',
    },
  })
