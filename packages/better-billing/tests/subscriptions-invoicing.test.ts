import { afterEach, describe, expect, it } from 'vitest'
import { catalog } from '../src/plugins/catalog/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { subscriptions } from '../src/plugins/subscriptions/index.js'
import { awa, contacts, settings } from './invoicing/settings.js'
import { testBilling, testClock } from './kit/index.js'

const closers: (() => Promise<void>)[] = []

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

describe('a period paid through its invoice', () => {
  it('is activated when the invoice carrying it is settled', async () => {
    const kit = await testBilling({
      clock: testClock('2027-01-01T00:00:00Z'),
      plugins: [catalog(), contacts(), invoicing(settings), subscriptions()],
    })
    closers.push(kit.close)
    const { billing } = kit
    await billing.catalog.createProduct({ key: 'payroll', kind: 'service', name: 'Payroll' })
    await billing.catalog.publishProduct({ key: 'payroll' })
    const plan = await billing.subscriptions.createPlan({
      every: { count: 1, unit: 'month' },
      name: 'Solo',
      price: { amountMinor: 10_000, currency: 'XAF' },
      products: [{ key: 'payroll' }],
      visibility: 'public',
    })
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: awa,
    })

    // La facture ajoute sa TVA : son total couvre la période.
    const invoice = await billing.invoicing.issue({
      context: { id: period.id, type: 'subscription-period' },
      idempotencyKey: period.id,
      lines: [{ description: 'Solo, janvier', quantity: 1, unitAmountMinor: 10_000 }],
      recipient: { ref: awa },
    })
    await billing.invoicing.recordPayment({
      amountMinor: invoice.dueMinor,
      currency: 'XAF',
      idempotencyKey: 'cash-1',
      paymentId: 'cash-1',
      invoiceId: invoice.invoiceId,
    })
    await billing.$processEvents()

    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ duePeriod: null, status: 'active' })
  })
})
