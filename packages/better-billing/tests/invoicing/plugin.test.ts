import { afterEach, describe, expect, it } from 'vitest'
import type { InvoicingOptions } from '../../src/plugins/invoicing/index.js'
import { invoicing } from '../../src/plugins/invoicing/index.js'
import { testBilling, testClock } from '../kit/index.js'

const clinic = {
  details: { name: 'Clinique Akwa', taxId: 'M0123456789' },
  ref: { id: 'akwa', type: 'company' },
}
const awa = { id: 'p-42', type: 'patient' }

const settings: InvoicingOptions = {
  currencies: ['XAF', 'EUR'],
  defaultCurrency: 'XAF',
  defaultTaxes: { document: [], lines: ['vat'] },
  issuer: clinic,
  numbering: ({ day, month, year }) => ({
    format: `FAC-${year}${month}${day}-{sequence:4}`,
    sequenceId: `invoice-${year}`,
  }),
  recipient: ({ recipient }) => (recipient.id === 'p-42' ? { name: 'Awa' } : undefined),
  taxes: { vat: { label: 'TVA', rateBp: 1925 } },
  timeZone: 'Africa/Douala',
}

const stay = {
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

const open: { close: () => Promise<void> }[] = []
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (kit) => await kit.close()))
})

const bench = async (change: Partial<InvoicingOptions> = {}) => {
  const clock = testClock('2027-01-15T08:00:00.000Z')
  const kit = await testBilling({ clock, plugins: [invoicing({ ...settings, ...change })] })
  open.push(kit)
  return { billing: kit.billing.invoicing, clock, kit }
}

const refusal = (code: string) => expect.objectContaining({ code })

describe('issuing an invoice', () => {
  it('numbers it, freezes the parties and computes the amounts of the page', async () => {
    const { billing, kit } = await bench()

    const invoice = await billing.issue({ ...stay, idempotencyKey: 'a' })

    expect(invoice).toMatchObject({
      currency: 'XAF',
      discountMinor: 4850,
      dueMinor: 41_917,
      issuedAt: '2027-01-15T08:00:00.000Z',
      issuer: clinic,
      number: 'FAC-20270115-0001',
      recipient: { details: { name: 'Awa' }, ref: awa },
      status: 'open',
      taxMinor: 6767,
      totalMinor: 41_917,
    })
    expect(invoice.lines.map((line) => [line.description, line.totalMinor, line.dueMinor])).toEqual(
      [
        ['Chambre, nuit', 30_588, 30_588],
        ['Analyses', 11_329, 11_329],
      ],
    )
    expect(invoice.lines[0]?.taxes).toMatchObject([
      { amountMinor: 4938, code: 'vat', label: 'TVA', rateBp: 1925, scope: 'line' },
    ])
    await expect(billing.get({ invoiceId: invoice.invoiceId })).resolves.toEqual(invoice)
    await expect(kit.events()).resolves.toMatchObject([
      {
        data: { number: 'FAC-20270115-0001', totalMinor: 41_917 },
        type: 'billing.invoice.issued.v1',
      },
    ])
  })

  it('gives the first answer again for the same key', async () => {
    const { billing, kit } = await bench()

    const first = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const again = await billing.issue({ ...stay, idempotencyKey: 'a' })

    expect(again).toEqual(first)
    await expect(kit.events()).resolves.toHaveLength(1)
    await expect(billing.createDraft({ ...stay, idempotencyKey: 'a' })).rejects.toThrow(
      refusal('IDEMPOTENCY_CONFLICT'),
    )
  })

  it('follows numbers without a hole when many arrive at once', async () => {
    const { billing } = await bench()

    const invoices = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        billing.issue({ ...stay, idempotencyKey: `k${index}` }),
      ),
    )

    expect(
      invoices.map((invoice) => invoice.number ?? '').toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(
      Array.from(
        { length: 20 },
        (_, index) => `FAC-20270115-${String(index + 1).padStart(4, '0')}`,
      ),
    )
  })

  it('consumes no number when it fails', async () => {
    const { billing } = await bench()

    await expect(billing.issue({ ...stay, currency: 'USD', idempotencyKey: 'a' })).rejects.toThrow(
      refusal('CURRENCY_UNSUPPORTED'),
    )

    await expect(billing.issue({ ...stay, idempotencyKey: 'b' })).resolves.toMatchObject({
      number: 'FAC-20270115-0001',
    })
  })

  it('takes what the call gives over the settings', async () => {
    const { billing } = await bench()

    const invoice = await billing.issue({
      currency: 'EUR',
      idempotencyKey: 'a',
      issuer: { details: { name: 'Autre' }, ref: { id: 'b', type: 'company' } },
      lines: [{ description: 'Soin', quantity: 1, taxes: [], unitAmountMinor: 1999 }],
      recipient: { details: { name: 'Paul' }, ref: { id: 'p-7', type: 'patient' } },
    })

    expect(invoice).toMatchObject({
      currency: 'EUR',
      issuer: { details: { name: 'Autre' } },
      recipient: { details: { name: 'Paul' } },
      totalMinor: 1999,
    })
  })

  it('refuses a tax, an issuer or a recipient it does not know', async () => {
    const { billing } = await bench()

    await expect(
      billing.issue({ ...stay, idempotencyKey: 'a', taxes: ['unknown'] }),
    ).rejects.toThrow(refusal('TAX_UNKNOWN'))
    await expect(
      billing.issue({
        ...stay,
        idempotencyKey: 'b',
        issuer: { ref: { id: 'x', type: 'company' } },
      }),
    ).rejects.toThrow(refusal('ISSUER_MISSING'))
    await expect(
      billing.issue({
        ...stay,
        idempotencyKey: 'c',
        recipient: { ref: { id: 'p-0', type: 'patient' } },
      }),
    ).rejects.toThrow(refusal('RECIPIENT_DETAILS_MISSING'))
  })

  it('refuses at start a setting that is wrong', () => {
    expect(() => invoicing({ ...settings, defaultCurrency: 'xaf' })).toThrow(
      refusal('SETTINGS_INVALID'),
    )
  })
})

describe('a draft', () => {
  it('can be rewritten, then issued with the settings of that day', async () => {
    let rate = 1925
    const { billing, kit } = await bench({
      taxes: () => ({ vat: { label: 'TVA', rateBp: rate } }),
    })
    const draft = await billing.createDraft({ ...stay, idempotencyKey: 'a' })
    expect(draft).toMatchObject({ number: null, status: 'draft', totalMinor: 41_917 })
    const { invoiceId } = draft

    await billing.updateDraft({
      invoiceId,
      lines: [{ description: 'Analyses', quantity: 1, unitAmountMinor: 10_000 }],
      recipient: { ref: awa },
    })
    rate = 2000
    const invoice = await billing.issue({ idempotencyKey: 'b', invoiceId })

    expect(invoice).toMatchObject({ invoiceId, status: 'open', totalMinor: 12_000 })
    await expect(billing.issue({ idempotencyKey: 'b', invoiceId })).resolves.toEqual(invoice)
    await expect(billing.issue({ idempotencyKey: 'c', invoiceId })).rejects.toThrow(
      refusal('INVOICE_NOT_DRAFT'),
    )
    await expect(kit.events()).resolves.toHaveLength(1)
  })

  it('can be discarded', async () => {
    const { billing } = await bench()
    const { invoiceId } = await billing.createDraft({ ...stay, idempotencyKey: 'a' })

    await expect(billing.discardDraft({ invoiceId })).resolves.toMatchObject({
      status: 'discarded',
    })
    await expect(billing.discardDraft({ invoiceId })).rejects.toThrow(refusal('INVOICE_NOT_DRAFT'))
    await expect(billing.get({ invoiceId: 'nobody' })).rejects.toThrow(refusal('INVOICE_NOT_FOUND'))
  })
})

describe('listing invoices', () => {
  it('filters by recipient and status, newest first', async () => {
    const { billing, clock } = await bench()
    await billing.issue({ ...stay, idempotencyKey: 'a' })
    clock.set('2027-01-16T08:00:00.000Z')
    await billing.createDraft({ ...stay, idempotencyKey: 'b' })

    const all = await billing.list({ limit: 10, recipient: awa })
    const drafts = await billing.list({ limit: 10, status: 'draft' })

    expect(all.map((invoice) => invoice.status)).toEqual(['draft', 'open'])
    expect(drafts).toHaveLength(1)
  })
})
