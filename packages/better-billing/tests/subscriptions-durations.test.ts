import { afterEach, describe, expect, it } from 'vitest'
import type { App } from './subscriptions-fixtures.js'
import { acme, closeAll, month, pay, start, xaf } from './subscriptions-fixtures.js'

afterEach(closeAll)

const yearly = { count: 12, discount: { percent: 10, type: 'percentage' } } as const
const durations = [
  { count: 1 },
  { count: 6, discount: { amountMinor: 3000, type: 'fixed' } },
  yearly,
] as const

const payroll = [{ includes: { employees: { value: 50 } }, key: 'payroll' }]

const terms = {
  every: month,
  price: xaf(10_000),
  products: payroll,
}

const standard = async (billing: App) =>
  await billing.subscriptions.createPlan({
    ...terms,
    durations: [...durations],
    name: 'Standard',
    visibility: 'public',
  })

const running = async (duration = 1) => {
  const app = await start()
  const plan = await standard(app.billing)
  const { period, subscription } = await app.billing.subscriptions.subscribe({
    duration,
    planVersionId: plan.planVersionId,
    subscriber: acme,
  })
  await pay(app, period)
  return { ...app, plan, subscriptionId: subscription.id }
}

describe('the durations of a plan', () => {
  it('are listed with how each amount is found', async () => {
    const { billing } = await start()
    await standard(billing)

    const { rows } = await billing.subscriptions.listPublicPlans({})

    expect(rows[0]?.durations).toStrictEqual([
      {
        baseMinor: 10_000,
        count: 1,
        discount: null,
        discountMinor: 0,
        installments: [1],
        perEveryMinor: 10_000,
        totalMinor: 10_000,
      },
      {
        baseMinor: 60_000,
        count: 6,
        discount: { amountMinor: 3000, type: 'fixed' },
        discountMinor: 3000,
        installments: [1],
        perEveryMinor: 9500,
        totalMinor: 57_000,
      },
      {
        baseMinor: 120_000,
        count: 12,
        discount: { percent: 10, type: 'percentage' },
        discountMinor: 12_000,
        installments: [1],
        perEveryMinor: 9000,
        totalMinor: 108_000,
      },
    ])
  })

  it('are one rhythm when the plan names none', async () => {
    const { billing } = await start()

    const plan = await billing.subscriptions.createPlan({
      ...terms,
      name: 'Simple',
      visibility: 'public',
    })

    expect(plan.durations).toMatchObject([{ count: 1, discount: null, totalMinor: 10_000 }])
  })

  it('takes money off a year', async () => {
    const { billing } = await start()

    const plan = await billing.subscriptions.createPlan({
      ...terms,
      durations: [{ count: 12, discount: { amountMinor: 20_000, type: 'fixed' } }],
      name: 'Year',
      visibility: 'public',
    })

    expect(plan.durations).toMatchObject([{ baseMinor: 120_000, totalMinor: 100_000 }])
  })

  it('cannot be listed twice', async () => {
    const { billing } = await start()

    await expect(
      billing.subscriptions.createPlan({
        ...terms,
        durations: [{ count: 1 }, { count: 1 }],
        name: 'Twice',
        visibility: 'public',
      }),
    ).rejects.toMatchObject({ code: 'VALUE_INVALID' })
  })
})

describe('a subscription for a duration', () => {
  it('owes the whole duration and runs for it', async () => {
    const app = await start()
    const plan = await standard(app.billing)

    const { period, subscription } = await app.billing.subscriptions.subscribe({
      duration: 12,
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    expect(period).toMatchObject({ amount: xaf(108_000), discountMinor: 12_000, duration: 12 })

    await pay(app, period)

    await expect(
      app.billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ duration: 12, paidUntil: '2028-01-01T00:00:00.000Z' })
  })

  it('is refused for a duration the plan does not sell', async () => {
    const { billing } = await start()
    const plan = await standard(billing)

    await expect(
      billing.subscriptions.subscribe({
        duration: 3,
        planVersionId: plan.planVersionId,
        subscriber: acme,
      }),
    ).rejects.toMatchObject({ code: 'DURATION_NOT_SOLD' })
  })

  it('keeps its duration when renewed', async () => {
    const { billing, subscriptionId } = await running(6)

    await expect(billing.subscriptions.renew({ subscriptionId })).resolves.toMatchObject({
      amount: xaf(57_000),
      duration: 6,
    })
  })

  it('moves to a longer duration, less what is paid and not used', async () => {
    const app = await running()
    app.clock.set('2027-01-16T00:00:00Z')

    const period = await app.billing.subscriptions.changePlan({
      duration: 12,
      planVersionId: app.plan.planVersionId,
      subscriptionId: app.subscriptionId,
    })
    expect(period).toMatchObject({ amount: xaf(102_839), creditMinor: 5161, duration: 12 })

    await pay(app, period)

    await expect(
      app.billing.subscriptions.get({ subscriptionId: app.subscriptionId }),
    ).resolves.toMatchObject({ duration: 12, paidUntil: '2028-01-16T00:00:00.000Z' })
  })

  it('changes duration at the end of the term', async () => {
    const app = await running()

    const period = await app.billing.subscriptions.changePlan({
      at: 'period-end',
      duration: 6,
      planVersionId: app.plan.planVersionId,
      subscriptionId: app.subscriptionId,
    })
    await pay(app, period)

    await expect(
      app.billing.subscriptions.get({ subscriptionId: app.subscriptionId }),
    ).resolves.toMatchObject({ duration: 6, paidUntil: '2027-08-01T00:00:00.000Z' })
  })

  it('prices added seats with the discount of its duration', async () => {
    const app = await start()
    const plan = await app.billing.subscriptions.createPlan({
      every: month,
      durations: [yearly],
      name: 'Seats',
      per: 'seat',
      price: xaf(10_000),
      products: [
        {
          includes: { credits: { allocation: 'per-seat', reset: 'month', value: 10 } },
          key: 'studio',
        },
      ],
      visibility: 'public',
    })
    const { period, subscription } = await app.billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 5,
      subscriber: acme,
    })
    expect(period).toMatchObject({ amount: xaf(540_000), duration: 12 })
    await pay(app, period)

    await expect(
      app.billing.subscriptions.addSeats({ quantity: 5, subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ amount: xaf(540_000) })
  })

  it('gives the same quota each month, however long it is paid for', async () => {
    const app = await start()
    const plan = await app.billing.subscriptions.createPlan({
      every: month,
      durations: [{ count: 12 }],
      name: 'Credits',
      price: xaf(10_000),
      products: [{ includes: { credits: { value: 100 } }, key: 'studio' }],
      visibility: 'public',
    })
    const { period } = await app.billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    await pay(app, period)
    const take = (operationKey: string) =>
      app.billing.entitlements.consume({
        amount: 100,
        beneficiary: acme,
        customer: acme,
        feature: 'credits',
        operationKey,
        product: 'studio',
      })

    await take('january')
    await expect(take('january-again')).rejects.toThrow()
    app.clock.set('2027-02-02T00:00:00Z')

    await expect(take('february')).resolves.toMatchObject({ amount: 100 })
  })
})

describe('an offer and a new version with durations', () => {
  it('copies the durations of its source, or imposes its own', async () => {
    const { billing } = await start()
    const plan = await standard(billing)
    const offered = { from: plan.planVersionId, subscriber: acme, validUntil: '2027-02-01' }

    const copied = await billing.subscriptions.createOffer(offered)
    expect(copied.plan.durations.map(({ count }) => count)).toStrictEqual([1, 6, 12])

    const own = await billing.subscriptions.createOffer({ ...offered, durations: [yearly] })
    await expect(billing.subscriptions.acceptOffer({ offerId: own.id })).resolves.toMatchObject({
      period: { amount: xaf(108_000), duration: 12 },
    })
  })

  it('does not move a subscriber to a version without their duration', async () => {
    const { billing, plan } = await running(12)
    const publish = (existingSubscribers: 'keep' | 'move-at-renewal') =>
      billing.subscriptions.publishPlanVersion({
        ...terms,
        durations: [{ count: 1 }],
        existingSubscribers,
        planId: plan.planId,
      })

    await expect(publish('move-at-renewal')).rejects.toMatchObject({ code: 'DURATION_IN_USE' })
    await expect(publish('keep')).resolves.toMatchObject({ number: 2 })
  })
})
