/** Rendre ou déplacer l'argent reçu (BB-38). */
import { afterAll, describe, expect, it } from 'vitest'
import { invoicing } from '../../src/plugins/invoicing/index.js'
import { testBilling } from '../kit/index.js'
import { awa, contacts, settings, stay } from './settings.js'

const closers: (() => Promise<void>)[] = []
afterAll(async () => {
  await Promise.all(closers.map((close) => close()))
})

const start = async () => {
  const kit = await testBilling({ plugins: [contacts(), invoicing(settings)] })
  closers.push(kit.close)
  return kit.billing
}
type Billing = Awaited<ReturnType<typeof start>>

const paid = async (billing: Billing, amountMinor: number) => {
  const invoice = await billing.invoicing.issue({ ...stay, idempotencyKey: 'i' })
  await billing.invoicing.recordPayment({
    amountMinor,
    currency: 'XAF',
    idempotencyKey: 'p',
    invoiceId: invoice.invoiceId,
    paymentId: 'MP-1',
  })
  return invoice
}
const money = async (billing: Billing) =>
  await billing.invoicing.listSettlements({ limit: 10, recipient: awa })
const giveBack = { currency: 'XAF', method: 'cash', reason: 'Erreur' } as const

describe('voiding an invoice that received money', () => {
  it('is refused unless the money is released', async () => {
    const billing = await start()
    const { invoiceId } = await paid(billing, 10_000)

    await expect(billing.invoicing.void({ invoiceId })).rejects.toMatchObject({
      code: 'INVOICE_HAS_SETTLEMENT',
    })
    await billing.invoicing.void({ invoiceId, releaseMoney: true })

    await expect(billing.invoicing.get({ invoiceId })).resolves.toMatchObject({
      paidMinor: 0,
      status: 'void',
    })
    const [settlement] = await money(billing)
    expect(settlement).toMatchObject({ allocations: [], availableMinor: 10_000 })
  })

  it('carries the money to the invoice that replaces it', async () => {
    const billing = await start()
    const { invoiceId } = await paid(billing, 10_000)

    const next = await billing.invoicing.replace({
      ...stay,
      idempotencyKey: 'r',
      invoiceId,
      releaseMoney: true,
    })

    expect(next).toMatchObject({ paidMinor: 10_000 })
    const [settlement] = await money(billing)
    expect(settlement?.availableMinor).toBe(0)
  })
})

describe('a refund', () => {
  it('takes back what a credit note left over, and no more', async () => {
    const billing = await start()
    const { invoiceId } = await paid(billing, 10_000)
    await billing.invoicing.issueCreditNote({
      idempotencyKey: 'c',
      invoiceId,
      lines: [{ description: 'Geste', quantity: 1, unitAmountMinor: 30_000 }],
      reason: 'Geste',
    })
    const { overpaidMinor } = await billing.invoicing.get({ invoiceId })
    expect(overpaidMinor).toBeGreaterThan(0)
    const asked = { ...giveBack, idempotencyKey: 'f', source: { invoiceId } }

    await expect(
      billing.invoicing.recordRefund({ ...asked, amountMinor: overpaidMinor + 1 }),
    ).rejects.toMatchObject({ code: 'REFUND_TOO_LARGE' })
    const refund = await billing.invoicing.recordRefund({ ...asked, amountMinor: overpaidMinor })

    expect(refund).toMatchObject({ amountMinor: overpaidMinor, number: 'PC-0001' })
    await expect(billing.invoicing.get({ invoiceId })).resolves.toMatchObject({
      overpaidMinor: 0,
    })
  })

  it('returns an unused advance once, under the same key', async () => {
    const billing = await start()
    const { settlementId } = await billing.invoicing.recordAdvance({
      amountMinor: 8000,
      currency: 'XAF',
      idempotencyKey: 'a',
      paymentId: 'MP-9',
      recipient: awa,
    })
    const asked = {
      ...giveBack,
      amountMinor: 8000,
      idempotencyKey: 'f',
      source: { settlementId },
    }

    const first = await billing.invoicing.recordRefund(asked)
    const again = await billing.invoicing.recordRefund(asked)

    expect(again.refundId).toBe(first.refundId)
    await expect(billing.invoicing.listRefunds({ limit: 10 })).resolves.toHaveLength(1)
    const [settlement] = await money(billing)
    expect(settlement?.availableMinor).toBe(0)
  })
})

describe('the right to refund', () => {
  it('is decided on the invoice or the settlement refunded', async () => {
    const billing = await start()
    const { invoiceId } = await paid(billing, 5000)
    const seen: unknown[] = []
    billing.$authorize(({ action, resource }) => {
      if (action === 'invoicing.recordRefund') {
        seen.push(resource.recipient)
        return false
      }
      return true
    })
    const staff = billing.$as({ id: 'claire', type: 'staff' })

    await expect(
      staff.invoicing.recordRefund({
        amountMinor: 1000,
        currency: 'XAF',
        method: 'cash',
        idempotencyKey: 'r',
        reason: 'trop-perçu',
        source: { invoiceId },
      }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    expect(seen).toHaveLength(1)
  })
})
