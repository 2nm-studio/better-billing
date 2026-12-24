import { afterAll, beforeAll, describe, expect, it as test } from 'vitest'
import type { DatabaseAdapter } from '../../src/core/index.js'
import { createBilling } from '../../src/core/index.js'
import { databases } from './databases.js'
import { suiteOptions } from './options.js'

const EMISSIONS = 50

const compose = (database: DatabaseAdapter) => createBilling({ ...suiteOptions, database })

const request = (idempotencyKey: string, patient: string) => ({
  idempotencyKey,
  lines: [{ description: 'Soin', quantity: 1, unitAmountMinor: 1000 }],
  recipient: { details: { name: 'Awa' }, ref: { id: patient, type: 'patient' } },
})

describe.each(databases)('invoicing with $name', ({ open }) => {
  let database: Awaited<ReturnType<typeof open>>
  let billing: ReturnType<typeof compose>

  beforeAll(async () => {
    database = await open()
    billing = compose(database.adapter)
  }, 120_000)
  afterAll(async () => {
    await database.close()
  })

  test('gives numbers that follow each other, without a hole', async () => {
    const invoices = await Promise.all(
      Array.from({ length: EMISSIONS }, (_, index) =>
        billing.invoicing.issue(request(`n${index}`, 'many')),
      ),
    )

    expect(new Set(invoices.map((invoice) => invoice.number))).toEqual(
      new Set(
        Array.from(
          { length: EMISSIONS },
          (_, index) => `invoice-${String(index + 1).padStart(4, '0')}`,
        ),
      ),
    )
  }, 60_000)

  test('keeps the whole document as it was issued', async () => {
    const issued = await billing.invoicing.issue({
      ...request('whole', 'whole'),
      context: { id: 's1', type: 'stay' },
      discount: { rateBp: 500 },
      dueOn: '2027-02-01',
    })

    await expect(billing.invoicing.get({ invoiceId: issued.invoiceId })).resolves.toEqual(issued)
    await expect(
      billing.invoicing.list({ limit: 5, recipient: issued.recipient.ref }),
    ).resolves.toHaveLength(1)
  })

  test('imputes an advance, then what payments announces, once', async () => {
    const context = { id: 's2', type: 'stay' }
    const patient = { id: 'paid', type: 'patient' }
    await billing.invoicing.recordAdvance({
      amountMinor: 500,
      context,
      currency: 'XAF',
      idempotencyKey: 'adv',
      paymentId: (
        await billing.payments.manual.record({
          amountMinor: 500,
          currency: 'XAF',
          payer: patient,
          target: context,
        })
      ).paymentId,
      recipient: patient,
    })
    const { invoiceId } = await billing.invoicing.issue({ ...request('p', 'paid'), context })
    const { paymentId } = await billing.payments.manual.record({
      amountMinor: 100,
      currency: 'XAF',
      payer: patient,
      target: { id: invoiceId, type: 'invoice' },
    })
    await billing.$processEvents()

    await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        billing.invoicing.recordPayment({ idempotencyKey: `again-${index}`, invoiceId, paymentId }),
      ),
    )

    await expect(billing.invoicing.get({ invoiceId })).resolves.toMatchObject({
      dueMinor: 593,
      paidMinor: 600,
    })
    await expect(
      billing.invoicing.listSettlements({ limit: 5, recipient: patient }),
    ).resolves.toHaveLength(2)
  }, 60_000)

  test('writes quotes and corrections', async () => {
    const { quoteId } = await billing.invoicing.issueQuote({
      ...request('q', 'quoted'),
      validUntil: '2999-01-01',
    })
    const { invoiceId } = await billing.invoicing.convertQuote({ idempotencyKey: 'c', quoteId })
    const note = await billing.invoicing.issueCreditNote({
      idempotencyKey: 'cn',
      invoiceId,
      lines: [{ description: 'Geste', quantity: 1, unitAmountMinor: 100 }],
      reason: 'x',
    })

    expect(note.totalMinor).toBe(119)
    await expect(billing.invoicing.getQuote({ quoteId })).resolves.toMatchObject({ invoiceId })
  })

  test('adds up what each recipient owes, per currency', async () => {
    await expect(
      billing.invoicing.receivables({ limit: 5, recipient: { id: 'many', type: 'patient' } }),
    ).resolves.toEqual([
      {
        currency: 'XAF',
        dueMinor: EMISSIONS * 1193,
        invoices: EMISSIONS,
        recipient: { id: 'many', type: 'patient' },
      },
    ])
  })
})
