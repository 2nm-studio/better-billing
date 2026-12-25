import { afterEach, describe, expect, it } from 'vitest'
import { invoicing } from '../../src/plugins/invoicing/index.js'
import { payments } from '../../src/plugins/payments/index.js'
import { manualProvider } from '../../src/plugins/payments/manual/index.js'
import { testBilling, testClock } from '../kit/index.js'
import { awa, contacts, settings, stay } from './settings.js'

const open: { close: () => Promise<void> }[] = []
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (kit) => await kit.close()))
})

const context = { id: 'sejour-1', type: 'stay' }
const refusal = (code: string) => expect.objectContaining({ code })

const alone = async () => {
  const clock = testClock('2027-01-15T08:00:00.000Z')
  const kit = await testBilling({
    clock,
    plugins: [contacts(), invoicing(settings)],
  })
  open.push(kit)
  return { billing: kit.billing.invoicing, clock, kit }
}

const withPayments = async () => {
  const kit = await testBilling({
    clock: testClock('2027-01-15T08:00:00.000Z'),
    plugins: [payments({ providers: [manualProvider()] }), contacts(), invoicing(settings)],
  })
  open.push(kit)
  const pay = async (invoiceId: string, amountMinor: number, currency = 'XAF') => {
    const attempt = await kit.billing.payments.manual.record({
      amountMinor,
      currency,
      payer: awa,
      target: { id: invoiceId, type: 'invoice' },
    })
    await kit.billing.$processEvents()
    return attempt
  }
  return { billing: kit.billing.invoicing, kit, pay }
}

const types = async (kit: { events: () => Promise<readonly { type: string }[]> }) =>
  (await kit.events()).map((event) => event.type)

describe('money announced by payments', () => {
  it('pays an invoice in part, then settles it, with a receipt each time', async () => {
    const { billing, kit, pay } = await withPayments()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })

    await pay(invoiceId, 20_000)

    const partly = await billing.get({ invoiceId })
    expect(partly).toMatchObject({ dueMinor: 21_917, paidMinor: 20_000, status: 'open' })
    expect(partly.lines.map((line) => line.dueMinor)).toEqual([10_588, 11_329])

    await pay(invoiceId, 21_917)

    await expect(billing.get({ invoiceId })).resolves.toMatchObject({ status: 'settled' })
    const settlements = await billing.listSettlements({ limit: 10, recipient: awa })
    expect(settlements.map((settlement) => settlement.number).toSorted()).toEqual([
      'REC-0001',
      'REC-0002',
    ])
    const seen = await types(kit)
    expect(seen.filter((type) => type === 'billing.receipt.issued.v1')).toHaveLength(2)
    expect(seen).toContain('billing.invoice.settled.v1')
  })

  it('keeps what is paid too much available', async () => {
    const { billing, pay } = await withPayments()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })

    await pay(invoiceId, 50_000)

    await expect(billing.listSettlements({ limit: 10 })).resolves.toMatchObject([
      {
        allocations: [{ amountMinor: 41_917, invoiceId }],
        amountMinor: 50_000,
        availableMinor: 8083,
        kind: 'payment',
      },
    ])
  })

  it('records without imputing what it cannot impute', async () => {
    const { billing, kit, pay } = await withPayments()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })

    await pay(invoiceId, 5000, 'EUR')
    await pay('unknown', 7000)
    await billing.void({ invoiceId })
    await pay(invoiceId, 100)

    const settlements = await billing.listSettlements({ limit: 10 })
    expect(
      settlements.map((settlement) => settlement.availableMinor).toSorted((a, b) => a - b),
    ).toEqual([100, 5000, 7000])
    const seen = await types(kit)
    expect(seen.filter((type) => type === 'billing.settlement.unallocated.v1')).toHaveLength(3)
  })

  it('keeps money for an unknown invoice even when no issuer can sign a receipt', async () => {
    const kit = await testBilling({
      plugins: [
        payments({ providers: [manualProvider()] }),
        contacts(),
        invoicing({ ...settings, issuer: undefined }),
      ],
    })
    open.push(kit)
    await kit.billing.payments.manual.record({
      amountMinor: 7000,
      currency: 'XAF',
      payer: awa,
      target: { id: 'unknown', type: 'invoice' },
    })

    await kit.billing.$processEvents()

    await expect(kit.billing.invoicing.listSettlements({ limit: 10 })).resolves.toMatchObject([
      { availableMinor: 7000, number: null, recipient: awa },
    ])
    const seen = await types(kit)
    expect(seen).toContain('billing.settlement.unallocated.v1')
    expect(seen).not.toContain('billing.receipt.issued.v1')
  })

  it('refuses to record by hand a payment that did not succeed', async () => {
    const { billing, kit } = await withPayments()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const { paymentId } = await kit.billing.payments.manual.declare({
      amountMinor: 1000,
      currency: 'XAF',
      payer: awa,
      reference: 'r',
      target: { id: invoiceId, type: 'invoice' },
    })

    await expect(
      billing.recordPayment({ idempotencyKey: 'p', invoiceId, paymentId }),
    ).rejects.toThrow(refusal('PAYMENT_NOT_SUCCEEDED'))
    await expect(
      billing.recordPayment({ idempotencyKey: 'q', invoiceId, paymentId: 'nobody' }),
    ).rejects.toThrow(refusal('PAYMENT_NOT_FOUND'))
  })

  it('takes a payment once, told twice', async () => {
    const { billing, pay } = await withPayments()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const { paymentId } = await pay(invoiceId, 1000)

    await billing.recordPayment({ idempotencyKey: 'p', invoiceId, paymentId })

    await expect(billing.listSettlements({ limit: 10 })).resolves.toHaveLength(1)
    await expect(billing.get({ invoiceId })).resolves.toMatchObject({ paidMinor: 1000 })
  })
})

describe('money recorded without payments', () => {
  const advance = {
    amountMinor: 20_000,
    context,
    currency: 'XAF',
    idempotencyKey: 'adv',
    paymentId: 'cash-1',
    recipient: awa,
  }

  it('imputes an advance when the invoice of the same case is issued', async () => {
    const { billing, kit } = await alone()
    const receipt = await billing.recordAdvance(advance)
    expect(receipt).toMatchObject({ availableMinor: 20_000, kind: 'advance', number: 'REC-0001' })

    await billing.issue({ ...stay, idempotencyKey: 'other' })
    const invoice = await billing.issue({ ...stay, context, idempotencyKey: 'a' })

    expect(invoice).toMatchObject({ dueMinor: 21_917, paidMinor: 20_000 })
    await expect(billing.listSettlements({ limit: 10 })).resolves.toMatchObject([
      { allocations: [{ invoiceId: invoice.invoiceId }], availableMinor: 0 },
    ])
    expect(await types(kit)).not.toContain('billing.settlement.unallocated.v1')
  })

  it('settles the invoice at once when the advance is larger', async () => {
    const { billing } = await alone()
    await billing.recordAdvance({ ...advance, amountMinor: 45_000 })

    const invoice = await billing.issue({ ...stay, context, idempotencyKey: 'a' })

    expect(invoice).toMatchObject({ dueMinor: 0, status: 'settled' })
    await expect(billing.listSettlements({ limit: 10 })).resolves.toMatchObject([
      { availableMinor: 3083 },
    ])
  })

  it('finds the advance of a case behind a hundred others', async () => {
    const { billing, clock } = await alone()
    await Promise.all(
      Array.from({ length: 101 }, (_, index) =>
        billing.recordAdvance({
          ...advance,
          context: { id: 'autre', type: 'stay' },
          idempotencyKey: `o${index}`,
          paymentId: `o${index}`,
        }),
      ),
    )
    clock.set('2027-01-16T08:00:00.000Z')
    await billing.recordAdvance(advance)

    const invoice = await billing.issue({ ...stay, context, idempotencyKey: 'a' })

    expect(invoice.paidMinor).toBe(20_000)
  }, 60_000)

  it('needs the amount when nothing else can tell it', async () => {
    const { billing } = await alone()

    await expect(
      billing.recordAdvance({ idempotencyKey: 'x', paymentId: 'p', recipient: awa }),
    ).rejects.toThrow(refusal('PAYMENT_DETAILS_MISSING'))
  })

  it('records a payment on an invoice once', async () => {
    const { billing } = await alone()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const given = { amountMinor: 1000, currency: 'XAF', invoiceId, paymentId: 'cash-9' }

    const first = await billing.recordPayment({ ...given, idempotencyKey: 'p' })

    await expect(billing.recordPayment({ ...given, idempotencyKey: 'p' })).resolves.toEqual(first)
    await expect(billing.recordPayment({ ...given, idempotencyKey: 'q' })).resolves.toEqual(first)
    await expect(billing.get({ invoiceId })).resolves.toMatchObject({ paidMinor: 1000 })
  })
})
