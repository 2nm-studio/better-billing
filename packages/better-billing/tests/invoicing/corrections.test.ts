import { afterEach, describe, expect, it } from 'vitest'
import { invoicing } from '../../src/plugins/invoicing/index.js'
import { testBilling, testClock } from '../kit/index.js'
import { awa, contacts, settings, stay } from './settings.js'

const open: { close: () => Promise<void> }[] = []
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (kit) => await kit.close()))
})

const bench = async () => {
  const kit = await testBilling({
    clock: testClock('2027-01-15T08:00:00.000Z'),
    plugins: [contacts(), invoicing(settings)],
  })
  open.push(kit)
  const billing = kit.billing.invoicing
  const invoice = await billing.issue({ ...stay, idempotencyKey: 'a' })
  return { billing, invoice, kit, invoiceId: invoice.invoiceId }
}

const night = [{ description: 'Nuit non faite', quantity: 1, unitAmountMinor: 10_000 }]
const refusal = (code: string) => expect.objectContaining({ code })
const types = async (kit: Awaited<ReturnType<typeof bench>>['kit']) =>
  (await kit.events()).map((event) => event.type)

describe('a credit note', () => {
  it('has its own number and lowers what is due', async () => {
    const { billing, invoiceId, kit } = await bench()

    const note = await billing.issueCreditNote({
      idempotencyKey: 'c',
      invoiceId,
      lines: night,
      reason: 'Sortie anticipée',
    })

    expect(note).toMatchObject({
      invoiceId,
      kind: 'credit',
      number: 'AV-0001',
      taxMinor: 1925,
      totalMinor: 11_925,
    })
    await expect(billing.get({ invoiceId })).resolves.toMatchObject({
      creditedMinor: 11_925,
      dueMinor: 29_992,
      status: 'open',
      totalMinor: 41_917,
    })
    await expect(types(kit)).resolves.toContain('billing.credit-note.issued.v1')
    await expect(
      billing.issueCreditNote({ idempotencyKey: 'c', invoiceId, lines: night, reason: 'x' }),
    ).resolves.toEqual(note)
  })

  it('keeps the rates of the invoice, even after they changed', async () => {
    let rate = 1925
    const kit = await testBilling({
      clock: testClock('2027-01-15T08:00:00.000Z'),
      plugins: [
        contacts(),
        invoicing({ ...settings, taxes: () => ({ vat: { label: 'TVA', rateBp: rate } }) }),
      ],
    })
    open.push(kit)
    const { invoiceId } = await kit.billing.invoicing.issue({ ...stay, idempotencyKey: 'a' })
    rate = 2500

    await expect(
      kit.billing.invoicing.issueCreditNote({
        idempotencyKey: 'c',
        invoiceId,
        lines: night,
        reason: 'x',
      }),
    ).resolves.toMatchObject({ taxMinor: 1925 })
  })

  it('cannot take back more than the invoice', async () => {
    const { billing, invoiceId } = await bench()

    await expect(
      billing.issueCreditNote({
        idempotencyKey: 'c',
        invoiceId,
        lines: [{ description: 'Trop', quantity: 5, unitAmountMinor: 10_000 }],
        reason: 'x',
      }),
    ).rejects.toThrow(refusal('CREDIT_TOO_LARGE'))
  })
})

describe('a debit note', () => {
  it('raises what is due, and forbids voiding', async () => {
    const { billing, invoiceId } = await bench()

    await billing.issueDebitNote({
      idempotencyKey: 'd',
      invoiceId,
      lines: night,
      reason: 'Oubli',
    })

    await expect(billing.get({ invoiceId })).resolves.toMatchObject({
      debitedMinor: 11_925,
      dueMinor: 53_842,
    })
    await expect(billing.void({ invoiceId })).rejects.toThrow(refusal('INVOICE_HAS_ADJUSTMENT'))
  })
})

describe('voiding and replacing', () => {
  it('voids an invoice nobody paid', async () => {
    const { billing, invoiceId, kit } = await bench()

    await expect(billing.void({ invoiceId })).resolves.toMatchObject({
      number: 'FAC-20270115-0001',
      status: 'void',
    })
    await expect(billing.void({ invoiceId })).rejects.toThrow(refusal('INVOICE_NOT_ISSUED'))
    await expect(types(kit)).resolves.toContain('billing.invoice.voided.v1')
  })

  it('replaces it by a new one, in one step', async () => {
    const { billing, invoiceId, kit } = await bench()

    const next = await billing.replace({
      idempotencyKey: 'r',
      invoiceId,
      lines: night,
      recipient: stay.recipient,
    })

    expect(next).toMatchObject({ number: 'FAC-20270115-0002', status: 'open', totalMinor: 11_925 })
    await expect(billing.get({ invoiceId })).resolves.toMatchObject({
      replacedById: next.invoiceId,
      status: 'replaced',
    })
    await expect(types(kit)).resolves.toContain('billing.invoice.replaced.v1')
    await expect(
      billing.replace({
        idempotencyKey: 'r',
        invoiceId,
        lines: night,
        recipient: stay.recipient,
      }),
    ).resolves.toEqual(next)
  })
})

describe('receivables', () => {
  it('says who owes how much, per currency', async () => {
    const { billing } = await bench()
    await billing.issue({ ...stay, idempotencyKey: 'b' })
    await billing.issue({
      currency: 'EUR',
      idempotencyKey: 'e',
      lines: [{ description: 'Soin', quantity: 1, taxes: [], unitAmountMinor: 1999 }],
      recipient: stay.recipient,
    })
    const paid = await billing.issue({ ...stay, idempotencyKey: 'v' })
    await billing.void({ invoiceId: paid.invoiceId })

    await expect(billing.receivables({ limit: 10 })).resolves.toEqual([
      { currency: 'EUR', dueMinor: 1999, invoices: 1, recipient: awa },
      { currency: 'XAF', dueMinor: 83_834, invoices: 2, recipient: awa },
    ])
    await expect(billing.receivables({ currency: 'EUR', limit: 10 })).resolves.toHaveLength(1)
  })
})
