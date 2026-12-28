import { afterEach, describe, expect, it } from 'vitest'
import { acme, closeAll, pay, start } from './subscriptions-fixtures.js'

afterEach(closeAll)

const xaf = (amountMinor: number) => ({ amountMinor, currency: 'XAF' })

const sms = async (beyond?: { amountMinor: number; currency: string }) => {
  const app = await start()
  const plan = await app.billing.subscriptions.createPlan({
    every: { count: 1, unit: 'month' },
    name: 'Clinique',
    price: xaf(20_000),
    products: [{ includes: { credits: { beyond, reset: 'month', value: 100 } }, key: 'studio' }],
    visibility: 'public',
  })
  const { period, subscription } = await app.billing.subscriptions.subscribe({
    planVersionId: plan.planVersionId,
    subscriber: acme,
  })
  await pay(app, period)
  const asked = { beneficiary: acme, customer: acme, feature: 'credits', product: 'studio' }
  const send = (amount: number, operationKey: string) =>
    app.billing.entitlements.consume({ ...asked, amount, operationKey })
  const note = (amount: number, operationKey: string) =>
    app.billing.entitlements.record({ ...asked, amount, operationKey })
  const owed = async () => {
    await app.billing.$processEvents()
    const view = await app.billing.subscriptions.get({ subscriptionId: subscription.id })
    return (view?.overagesDue ?? []).toSorted((a, b) => b.amount.amountMinor - a.amount.amountMinor)
  }
  return { ...app, asked, note, owed, send, subscriptionId: subscription.id }
}

describe('beyond the included quantity', () => {
  it('refuses without a price, and always records what already happened', async () => {
    const { asked, billing, note, owed, send, subscriptionId } = await sms()
    await send(99, 'a')
    await expect(send(3, 'b')).rejects.toMatchObject({ code: 'LIMIT_REACHED' })
    await note(3, 'c')
    await note(5, 'd')
    await note(5, 'd')
    await expect(billing.entitlements.check(asked)).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
      used: 107,
    })
    await expect(billing.entitlements.claimOverage({ subscriptionId })).resolves.toStrictEqual({
      amount: null,
    })
    await expect(owed()).resolves.toStrictEqual([])
  })

  it('accepts over the quota with a price, and owes it exactly once', async () => {
    const { asked, billing, owed, send, subscriptionId, ...app } = await sms(xaf(25))
    await send(90, 'a')
    await send(30, 'b')
    await expect(billing.entitlements.check(asked)).resolves.toMatchObject({ allowed: true })
    await expect(billing.entitlements.claimOverage({ subscriptionId })).resolves.toStrictEqual({
      amount: xaf(500),
    })
    await expect(billing.entitlements.claimOverage({ subscriptionId })).resolves.toStrictEqual({
      amount: null,
    })
    const [due] = await owed()
    expect(due).toMatchObject({ amount: xaf(500), kind: 'overage', status: 'due' })
    if (!due) {
      throw new Error('nothing owed')
    }
    await pay({ billing, ...app }, due)
    await expect(owed()).resolves.toStrictEqual([])
  })

  it('counts a reservation once confirmed, for what was used', async () => {
    const { asked, billing, subscriptionId } = await sms(xaf(25))
    await billing.entitlements.reserve({ ...asked, amount: 130, operationKey: 'r' })
    await expect(billing.entitlements.claimOverage({ subscriptionId })).resolves.toStrictEqual({
      amount: null,
    })
    await billing.entitlements.confirm({ amount: 110, operationKey: 'r' })
    await expect(billing.entitlements.claimOverage({ subscriptionId })).resolves.toStrictEqual({
      amount: xaf(250),
    })
  })

  it('claims by itself at renewal and at cancellation', async () => {
    const { billing, owed, send, subscriptionId } = await sms(xaf(10))
    await send(150, 'a')
    await billing.subscriptions.renew({ subscriptionId })
    await expect(owed()).resolves.toMatchObject([{ amount: xaf(500) }])
    await send(20, 'b')
    await billing.subscriptions.cancel({ subscriptionId })
    await expect(owed()).resolves.toMatchObject([{ amount: xaf(500) }, { amount: xaf(200) }])
  })

  it('refuses a price in another currency than the plan', async () => {
    await expect(sms({ amountMinor: 1, currency: 'EUR' })).rejects.toMatchObject({
      code: 'VALUE_INVALID',
    })
  })
})
