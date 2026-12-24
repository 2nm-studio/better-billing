import { invoicing } from '../../src/plugins/invoicing/index.js'
import { drizzleInvoicing } from '../../src/plugins/invoicing/repository/drizzle/index.js'
import { prismaInvoicing } from '../../src/plugins/invoicing/repository/prisma/index.js'
import { payments } from '../../src/plugins/payments/index.js'
import { manualProvider } from '../../src/plugins/payments/manual/index.js'

export const suiteOptions = {
  plugins: [
    payments({ providers: [manualProvider()] }),
    invoicing({
      currencies: ['XAF', 'EUR'],
      defaultCurrency: 'XAF',
      defaultTaxes: { document: [], lines: ['vat'] },
      issuer: { details: { name: 'Clinique' }, ref: { id: 'akwa', type: 'company' } },
      numbering: ({ documentType }) => ({
        format: `${documentType}-{sequence:4}`,
        sequenceId: documentType,
      }),
      repository: { drizzle: drizzleInvoicing, prisma: prismaInvoicing },
      taxes: { vat: { label: 'TVA', rateBp: 1925 } },
    }),
  ],
}
