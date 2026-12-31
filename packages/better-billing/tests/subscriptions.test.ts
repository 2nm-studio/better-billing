import { afterEach, describe, expect, it } from 'vitest'
import {
  acme,
  closeAll,
  eventNames,
  other,
  pay,
  payrollPlan,
  start,
  studioPlan,
  xaf,
} from './subscriptions-fixtures.js'

afterEach(closeAll)

describe('plans', () => {
  it('numbers two versions published at the same instant one after the other', async () => {
    const { billing } = await start()
    const { planId } = await payrollPlan(billing)
    const publish = () =>
      billing.subscriptions.publishPlanVersion({
        every: { count: 1, unit: 'month' },
        planId,
        price: xaf(55_000),
        products: [{ includes: { employees: { value: 60 } }, key: 'payroll' }],
      })

    const versions = await Promise.all([publish(), publish()])

    expect(versions.map(({ number }) => number).sort((a, b) => a - b)).toStrictEqual([2, 3])
  })

  it('publishes versions without changing the old ones', async () => {
    const { billing } = await start()
    const first = await payrollPlan(billing)
    const second = await billing.subscriptions.publishPlanVersion({
      every: { count: 1, unit: 'month' },
      existingSubscribers: 'keep',
      planId: first.planId,
      price: xaf(55_000),
      products: [{ includes: { employees: { value: 60 } }, key: 'payroll' }],
    })

    expect(second).toMatchObject({ number: 2, price: xaf(55_000) })
    await expect(
      billing.subscriptions.getPlanVersion({ planVersionId: first.planVersionId }),
    ).resolves.toMatchObject({ number: 1, price: xaf(50_000) })
    await expect(billing.subscriptions.listPublicPlans({})).resolves.toMatchObject({
      rows: [{ number: 2 }],
      total: 1,
    })
    await expect(
      billing.subscriptions.subscribe({ planVersionId: first.planVersionId, subscriber: acme }),
    ).rejects.toMatchObject({ code: 'PLAN_NOT_AVAILABLE' })
  })

  it('refuses what a plan cannot give', async () => {
    const { billing } = await start()
    const plan = (products: Parameters<typeof billing.subscriptions.createPlan>[0]['products']) =>
      billing.subscriptions.createPlan({
        every: { count: 1, unit: 'month' },
        name: 'Broken',
        price: xaf(1),
        products,
        visibility: 'public',
      })

    await expect(plan([{ key: 'nothing' }])).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' })
    await expect(
      plan([{ includes: { drinks: { value: 1 } }, key: 'payroll' }]),
    ).rejects.toMatchObject({ code: 'FEATURE_UNKNOWN' })
    await expect(
      plan([{ includes: { employees: { value: 'many' } }, key: 'payroll' }]),
    ).rejects.toMatchObject({ code: 'VALUE_INVALID' })
    await expect(
      plan([{ includes: { employees: { allocation: 'per-seat', value: 1 } }, key: 'payroll' }]),
    ).rejects.toMatchObject({ code: 'ALLOCATION_NOT_ALLOWED' })
    await expect(
      billing.subscriptions.createPlan({
        every: { count: 1, unit: 'month' },
        name: 'Broken',
        price: { amountMinor: 1, currency: 'XXZ' },
        products: [{ key: 'payroll' }],
        visibility: 'public',
      }),
    ).rejects.toMatchObject({ code: 'CURRENCY_UNKNOWN' })
  })
})

describe('periods', () => {
  it('activates a period when the exact amount is paid', async () => {
    const app = await start()
    const { billing, events } = app
    const plan = await payrollPlan(billing)
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })

    expect(period).toMatchObject({ amount: xaf(50_000), status: 'due' })
    expect(subscription).toMatchObject({ paidUntil: null, status: 'pending' })

    app.clock.set('2027-01-03T00:00:00Z')
    await pay(app, period)
    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ paidUntil: '2027-02-03T00:00:00.000Z', status: 'active' })
    expect(eventNames(await events())).toEqual([
      'subscription.period-opened',
      'subscription.period-activated',
    ])

    app.clock.set('2027-02-03T00:00:00Z')
    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ status: 'expired' })
  })

  it('reports a payment of another amount and activates once', async () => {
    const app = await start()
    const { billing, events } = app
    const plan = await payrollPlan(billing)
    const { period } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    await pay(app, { amount: xaf(10), id: period.id })

    expect(eventNames(await events())).toContain('subscription.payment-unmatched')
    await billing.subscriptions.activatePeriod({ periodId: period.id, reference: 'cash-1' })
    await billing.subscriptions.activatePeriod({ periodId: period.id })
    expect(
      eventNames(await events()).filter((name) => name === 'subscription.period-activated'),
    ).toHaveLength(1)
  })

  it('renews from the end when paid early, from the payment when paid late', async () => {
    const app = await start()
    const { billing } = app
    const plan = await payrollPlan(billing)
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    await pay(app, period)
    const next = await billing.subscriptions.renew({ subscriptionId: subscription.id })
    await expect(
      billing.subscriptions.renew({ subscriptionId: subscription.id }),
    ).rejects.toMatchObject({ code: 'PERIOD_ALREADY_DUE' })
    app.clock.set('2027-01-27T00:00:00Z')
    await expect(
      billing.subscriptions.activatePeriod({ periodId: next.id }),
    ).resolves.toMatchObject({
      endsAt: '2027-03-01T00:00:00.000Z',
      startsAt: '2027-02-01T00:00:00.000Z',
    })

    app.clock.set('2027-04-10T00:00:00Z')
    const late = await billing.subscriptions.renew({ subscriptionId: subscription.id })
    await expect(
      billing.subscriptions.activatePeriod({ periodId: late.id }),
    ).resolves.toMatchObject({ startsAt: '2027-04-10T00:00:00.000Z' })
  })

  it('opens one period when two renewals arrive together', async () => {
    const app = await start()
    const { billing } = app
    const plan = await payrollPlan(billing)
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    await pay(app, period)
    const both = await Promise.allSettled([
      billing.subscriptions.renew({ subscriptionId: subscription.id }),
      billing.subscriptions.renew({ subscriptionId: subscription.id }),
    ])
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  })

  it('activates a free plan at once and stops renewing after a cancellation', async () => {
    const app = await start()
    const { billing } = app
    const plan = await payrollPlan(billing, 0, 'Free')
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    expect(period.status).toBe('paid')
    expect(subscription.status).toBe('active')
    await billing.subscriptions.cancel({ subscriptionId: subscription.id })
    await expect(
      billing.subscriptions.renew({ subscriptionId: subscription.id }),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_CANCELLED' })
  })
})

describe('seats and plan changes', () => {
  it('multiplies the price by the seats and prorates added ones', async () => {
    const app = await start()
    const { billing } = app
    const plan = await studioPlan(billing)
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 40,
      subscriber: acme,
    })
    expect(period.amount).toEqual(xaf(800_000))
    await pay(app, period)

    app.clock.set('2027-01-12T00:00:00Z')
    const supplement = await billing.subscriptions.addSeats({
      quantity: 10,
      subscriptionId: subscription.id,
    })
    expect(supplement.amount).toEqual(xaf(129_032))
    await pay(app, supplement)
    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ paidUntil: '2027-02-01T00:00:00.000Z', quantity: 50 })

    await billing.subscriptions.removeSeats({ quantity: 30, subscriptionId: subscription.id })
    const next = await billing.subscriptions.renew({ subscriptionId: subscription.id })
    expect(next).toMatchObject({ amount: xaf(400_000), quantity: 20 })
  })

  it('refuses several seats on a plan sold without seats', async () => {
    const { billing } = await start()
    const plan = await payrollPlan(billing)
    await expect(
      billing.subscriptions.subscribe({
        planVersionId: plan.planVersionId,
        quantity: 3,
        subscriber: acme,
      }),
    ).rejects.toMatchObject({ code: 'QUANTITY_NOT_SUPPORTED' })
  })

  it('credits what is left of the old plan', async () => {
    const app = await start()
    const { billing } = app
    const small = await payrollPlan(billing, 30_000, 'Solo')
    const large = await payrollPlan(billing, 60_000, 'Suite')
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: small.planVersionId,
      subscriber: acme,
    })
    await pay(app, period)
    app.clock.set('2027-01-16T00:00:00Z')

    const change = await billing.subscriptions.changePlan({
      planVersionId: large.planVersionId,
      subscriptionId: subscription.id,
    })
    expect(change).toMatchObject({ amount: xaf(44_517), creditMinor: 15_483 })
    await pay(app, change)
    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({
      paidUntil: '2027-02-16T00:00:00.000Z',
      planVersionId: large.planVersionId,
    })
  })
})

describe('private offers', () => {
  it('copies a plan, corrects it and is accepted once', async () => {
    const app = await start()
    const { billing } = app
    const plan = await payrollPlan(billing)
    const offer = await billing.subscriptions.createOffer({
      from: plan.planVersionId,
      price: xaf(60_000),
      products: [
        { includes: { employees: { value: 80 }, stamp: { value: false } }, key: 'payroll' },
      ],
      subscriber: acme,
      validUntil: '2027-01-15T00:00:00.000Z',
    })
    expect(offer).toMatchObject({
      plan: {
        price: xaf(60_000),
        products: [{ includes: { employees: { value: 80 } }, key: 'payroll' }],
        visibility: 'private',
      },
      status: 'open',
    })
    expect(offer.plan.products[0]?.includes).not.toHaveProperty('stamp')
    await expect(billing.subscriptions.listPublicPlans({})).resolves.toMatchObject({ total: 1 })
    await expect(
      billing.subscriptions.subscribe({
        planVersionId: offer.plan.planVersionId,
        subscriber: acme,
      }),
    ).rejects.toMatchObject({ code: 'PLAN_NOT_AVAILABLE' })

    const first = await billing.subscriptions.acceptOffer({ offerId: offer.id })
    const again = await billing.subscriptions.acceptOffer({ offerId: offer.id })
    expect(again.subscription.id).toBe(first.subscription.id)
    expect(first.period.amount).toEqual(xaf(60_000))
  })

  it('replaces the open offer and expires', async () => {
    const app = await start()
    const { billing } = app
    const plan = await payrollPlan(billing)
    const offer = () =>
      billing.subscriptions.createOffer({
        from: plan.planVersionId,
        subscriber: acme,
        validUntil: '2027-01-15T00:00:00.000Z',
      })
    const old = await offer()
    const next = await offer()
    await expect(billing.subscriptions.acceptOffer({ offerId: old.id })).rejects.toMatchObject({
      code: 'OFFER_NOT_OPEN',
    })
    app.clock.set('2027-01-15T00:00:00Z')
    await expect(billing.subscriptions.acceptOffer({ offerId: next.id })).rejects.toMatchObject({
      code: 'OFFER_EXPIRED',
    })
    await expect(billing.subscriptions.getOffer({ offerId: next.id })).resolves.toMatchObject({
      status: 'expired',
    })
  })

  it('shows a subscription and an offer to their subscriber only', async () => {
    const { billing } = await start()
    const plan = await payrollPlan(billing)
    const { subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    await expect(
      billing.$as(acme).subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ id: subscription.id })
    await expect(
      billing.$as(other).subscriptions.get({ subscriptionId: subscription.id }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(billing.$as(acme).subscriptions.list({ subscriber: acme })).resolves.toMatchObject(
      { total: 1 },
    )
    await expect(billing.$as(acme).subscriptions.list({})).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
  })
})

const fiveSeats = async () => {
  const app = await start('2027-04-01T00:00:00Z')
  const plan = await studioPlan(app.billing)
  const { period, subscription } = await app.billing.subscriptions.subscribe({
    planVersionId: plan.planVersionId,
    quantity: 5,
    subscriber: acme,
  })
  await pay(app, period)
  app.clock.set('2027-04-21T00:00:00Z')
  const add = async (quantity: number) =>
    await app.billing.subscriptions.addSeats({ quantity, subscriptionId: subscription.id })
  const read = async () => await app.billing.subscriptions.get({ subscriptionId: subscription.id })
  return { ...app, add, read, subscription }
}

describe('everything starts at the confirmation', () => {
  it('changes nothing while the payment is not confirmed', async () => {
    const { add, clock, read } = await fiveSeats()
    await add(10)
    clock.set('2027-04-26T00:00:00Z')

    await expect(read()).resolves.toMatchObject({
      paidUntil: '2027-05-01T00:00:00.000Z',
      quantity: 5,
    })
  })

  it('keeps the due date of seats confirmed at once', async () => {
    const app = await fiveSeats()
    const supplement = await app.add(10)
    expect(supplement.amount).toStrictEqual(xaf(66_666))
    await pay(app, supplement)

    await expect(app.read()).resolves.toMatchObject({
      paidUntil: '2027-05-01T00:00:00.000Z',
      quantity: 15,
    })
  })

  it('pushes the due date of seats confirmed late', async () => {
    const app = await fiveSeats()
    const supplement = await app.add(10)
    app.clock.set('2027-04-26T00:00:00Z')
    await pay(app, supplement)

    await expect(app.read()).resolves.toMatchObject({
      paidUntil: '2027-05-04T08:00:00.000Z',
      quantity: 15,
    })

    const next = await app.billing.subscriptions.renew({ subscriptionId: app.subscription.id })
    await pay(app, next)
    await expect(app.read()).resolves.toMatchObject({ paidUntil: '2027-06-04T08:00:00.000Z' })
  })

  it('prices further seats on what a day is worth after a push', async () => {
    const app = await fiveSeats()
    const supplement = await app.add(10)
    app.clock.set('2027-04-26T00:00:00Z')
    await pay(app, supplement)

    const more = await app.add(15)
    expect(more.amount).toStrictEqual(xaf(83_332))
    await pay(app, more)
    await expect(app.read()).resolves.toMatchObject({
      paidUntil: '2027-05-04T08:00:00.000Z',
      quantity: 30,
    })
  })

  it('counts a renewal paid in advance in what is left', async () => {
    const app = await fiveSeats()
    await pay(app, await app.billing.subscriptions.renew({ subscriptionId: app.subscription.id }))
    const supplement = await app.add(10)
    expect(supplement.amount).toStrictEqual(xaf(273_333))
    app.clock.set('2027-04-26T00:00:00Z')
    await pay(app, supplement)

    await expect(app.read()).resolves.toMatchObject({ paidUntil: '2027-06-04T08:00:00.000Z' })
  })

  it('gives days from the confirmation to seats confirmed after the term', async () => {
    const app = await fiveSeats()
    const supplement = await app.add(10)
    app.clock.set('2027-05-10T00:00:00Z')
    await pay(app, supplement)

    await expect(app.read()).resolves.toMatchObject({
      paidUntil: '2027-05-16T16:00:00.000Z',
      quantity: 15,
      status: 'active',
    })
  })

  it('counts what is left of the old plan at the confirmation', async () => {
    const app = await start()
    const { billing } = app
    const small = await payrollPlan(billing, 30_000, 'Solo')
    const large = await payrollPlan(billing, 60_000, 'Suite')
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: small.planVersionId,
      subscriber: acme,
    })
    await pay(app, period)
    app.clock.set('2027-01-16T00:00:00Z')
    const change = await billing.subscriptions.changePlan({
      planVersionId: large.planVersionId,
      subscriptionId: subscription.id,
    })
    app.clock.set('2027-01-26T00:00:00Z')
    await pay(app, change)

    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({
      // 50 323 XAF sur un plan à 60 000, soit 26 jours (et 18 s d'arrondi).
      paidUntil: '2027-02-21T00:00:18.720Z',
      planVersionId: large.planVersionId,
    })
  })

  it('gives more than a period when what is left is worth more', async () => {
    const app = await start('2027-04-01T00:00:00Z')
    const { billing } = app
    const large = await payrollPlan(billing, 45_000, 'Suite')
    const small = await payrollPlan(billing, 30_000, 'Solo')
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: large.planVersionId,
      subscriber: acme,
    })
    await pay(app, period)

    const change = await billing.subscriptions.changePlan({
      planVersionId: small.planVersionId,
      subscriptionId: subscription.id,
    })

    expect(change.amount).toStrictEqual(xaf(0))
    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ paidUntil: '2027-05-16T00:00:00.000Z' })
  })
})
