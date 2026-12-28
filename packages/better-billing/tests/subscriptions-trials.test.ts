import { afterEach, describe, expect, it } from 'vitest'
import type { App } from './subscriptions-fixtures.js'
import {
  acme,
  closeAll,
  month,
  other,
  pay,
  payrollPlan,
  start,
  xaf,
} from './subscriptions-fixtures.js'

afterEach(closeAll)

const trial = { every: { count: 14, unit: 'day' } as const }

const proPlan = async (billing: App, extra: Record<string, unknown> = {}) =>
  await billing.subscriptions.createPlan({
    every: month,
    name: 'Pro',
    price: xaf(20_000),
    products: [{ includes: { employees: { value: 50 }, stamp: { value: true } }, key: 'payroll' }],
    visibility: 'public',
    ...extra,
  })

const freePlan = async (billing: App, name = 'Free') =>
  await billing.subscriptions.createPlan({
    every: month,
    name,
    price: xaf(0),
    products: [{ includes: { employees: { value: 3 } }, key: 'payroll' }],
    visibility: 'public',
  })

const subscribe = async (billing: App, planVersionId: string, subscriber = acme) =>
  await billing.subscriptions.subscribe({ planVersionId, subscriber })

/** Ce que le client peut faire, une fois les événements lus. */
const rights = async (billing: App, feature: string) => {
  await billing.$processEvents()
  return await billing.entitlements.check({
    beneficiary: acme,
    customer: acme,
    feature,
    product: 'payroll',
  })
}

const read = async (billing: App, subscriptionId: string) =>
  await billing.subscriptions.get({ subscriptionId })

const sweep = async (billing: App) => {
  await billing.$runTask('subscriptions.endTerms')
}

describe('trial', () => {
  it('starts at zero with the rights of the plan and its differences', async () => {
    const { billing } = await start()
    const plan = await proPlan(billing, {
      trial: {
        ...trial,
        overrides: { payroll: { employees: { value: 5 }, stamp: { value: false } } },
      },
    })

    const { period, subscription } = await subscribe(billing, plan.planVersionId)

    expect(period).toMatchObject({ amount: xaf(0), kind: 'trial', status: 'paid' })
    expect(subscription).toMatchObject({
      paidUntil: '2027-01-15T00:00:00.000Z',
      status: 'trialing',
    })
    await expect(rights(billing, 'employees')).resolves.toMatchObject({ allowed: true, limit: 5 })
    await expect(rights(billing, 'stamp')).resolves.toMatchObject({ allowed: false })
  })

  it('refuses a difference that the plan could not give', async () => {
    const { billing } = await start()
    const broken = (overrides: object) => proPlan(billing, { trial: { ...trial, overrides } })

    await expect(broken({ payroll: { drinks: { value: 1 } } })).rejects.toMatchObject({
      code: 'FEATURE_UNKNOWN',
    })
    await expect(broken({ payroll: { employees: { value: 'many' } } })).rejects.toMatchObject({
      code: 'VALUE_INVALID',
    })
    await expect(broken({ studio: { projects: { value: 1 } } })).rejects.toMatchObject({
      code: 'VALUE_INVALID',
    })
  })

  it('is given once for a subscriber and a plan, even at the same instant', async () => {
    const { billing } = await start()
    const plan = await proPlan(billing, { trial })

    const both = await Promise.all([
      subscribe(billing, plan.planVersionId),
      subscribe(billing, plan.planVersionId),
    ])
    expect(both.map(({ period }) => period.kind).sort((a, b) => a.localeCompare(b))).toStrictEqual([
      'first',
      'trial',
    ])
    await expect(subscribe(billing, plan.planVersionId, other)).resolves.toMatchObject({
      period: { kind: 'trial' },
    })
  })

  it('moves to the paid plan when the period opened before its end is paid', async () => {
    const app = await start()
    const { billing, clock } = app
    const plan = await proPlan(billing, {
      trial: { ...trial, overrides: { payroll: { employees: { value: 5 } } } },
    })
    const { subscription } = await subscribe(billing, plan.planVersionId)

    clock.set('2027-01-10T00:00:00Z')
    const next = await billing.subscriptions.renew({ subscriptionId: subscription.id })
    expect(next).toMatchObject({ amount: xaf(20_000), status: 'due' })
    await pay(app, next)

    clock.set('2027-01-15T00:00:01Z')
    await sweep(billing)
    await expect(read(billing, subscription.id)).resolves.toMatchObject({
      paidUntil: '2027-02-15T00:00:00.000Z',
      status: 'active',
    })
    await expect(rights(billing, 'employees')).resolves.toMatchObject({ limit: 50 })
  })

  it('opens the period to pay at the end when nobody did', async () => {
    const { billing, clock } = await start()
    const plan = await proPlan(billing, { trial })
    const { subscription } = await subscribe(billing, plan.planVersionId)

    clock.set('2027-01-15T00:00:01Z')
    await sweep(billing)

    await expect(read(billing, subscription.id)).resolves.toMatchObject({
      duePeriod: { amount: xaf(20_000), kind: 'renewal' },
      status: 'expired',
    })
  })

  it('stops with a trial that ends, and offers nothing to renew', async () => {
    const { billing, clock } = await start()
    const plan = await proPlan(billing, { trial: { ...trial, atEnd: 'end' } })
    const { subscription } = await subscribe(billing, plan.planVersionId)

    await expect(
      billing.subscriptions.renew({ subscriptionId: subscription.id }),
    ).rejects.toMatchObject({ code: 'TRIAL_ENDS' })
    clock.set('2027-01-15T00:00:01Z')
    await sweep(billing)
    await expect(read(billing, subscription.id)).resolves.toMatchObject({
      duePeriod: null,
      status: 'expired',
    })
  })
})

describe('during a trial', () => {
  it('takes no further seat', async () => {
    const { billing } = await start()
    const plan = await proPlan(billing, { per: 'seat', products: [{ key: 'payroll' }], trial })
    const { subscription } = await subscribe(billing, plan.planVersionId)

    await expect(
      billing.subscriptions.addSeats({ quantity: 1, subscriptionId: subscription.id }),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_IN_TRIAL' })
  })
})

describe('end of a subscription', () => {
  it.each([
    ['a trial that ends', { trial: { ...trial, atEnd: 'end' } }],
    ['an unpaid trial', { trial }],
  ])('falls back to the free plan after %s', async (_cause, extra) => {
    const { billing, clock } = await start()
    const free = await freePlan(billing)
    const plan = await proPlan(billing, { ...extra, fallbackPlanId: free.planId })
    const { subscription } = await subscribe(billing, plan.planVersionId)

    clock.set('2027-01-15T00:00:01Z')
    await sweep(billing)

    await expect(read(billing, subscription.id)).resolves.toMatchObject({
      cancelledAt: null,
      duePeriod: null,
      id: subscription.id,
      planVersionId: free.planVersionId,
      status: 'active',
    })
    await expect(rights(billing, 'employees')).resolves.toMatchObject({ limit: 3 })
  })

  it('falls back after an unpaid renewal and after a cancellation', async () => {
    const app = await start()
    const { billing, clock } = app
    const free = await freePlan(billing)
    const plan = await proPlan(billing, { fallbackPlanId: free.planId })
    const unpaid = await subscribe(billing, plan.planVersionId)
    const left = await subscribe(billing, plan.planVersionId, other)
    await pay(app, unpaid.period)
    await pay(app, left.period)
    await billing.subscriptions.renew({ subscriptionId: unpaid.subscription.id })
    const cancelled = await billing.subscriptions.cancel({ subscriptionId: left.subscription.id })
    expect(cancelled).toMatchObject({ planVersionId: plan.planVersionId, status: 'active' })

    clock.set('2027-02-01T00:00:01Z')
    await sweep(billing)

    const after = await Promise.all(
      [unpaid, left].map(({ subscription }) => read(billing, subscription.id)),
    )
    for (const view of after) {
      expect(view).toMatchObject({
        cancelledAt: null,
        planVersionId: free.planVersionId,
        status: 'active',
      })
    }
  })

  it('lets a cancellation choose another free plan or nothing', async () => {
    const app = await start()
    const { billing, clock } = app
    const free = await freePlan(billing)
    const lite = await freePlan(billing, 'Lite')
    const plan = await proPlan(billing, { fallbackPlanId: free.planId })
    const moved = await subscribe(billing, plan.planVersionId)
    const stopped = await subscribe(billing, plan.planVersionId, other)
    await pay(app, moved.period)
    await pay(app, stopped.period)
    await billing.subscriptions.cancel({
      fallbackPlanId: lite.planId,
      subscriptionId: moved.subscription.id,
    })
    await billing.subscriptions.cancel({
      fallbackPlanId: null,
      subscriptionId: stopped.subscription.id,
    })

    clock.set('2027-02-01T00:00:01Z')
    await sweep(billing)
    await sweep(billing)

    await expect(read(billing, moved.subscription.id)).resolves.toMatchObject({
      planVersionId: lite.planVersionId,
      status: 'active',
    })
    await expect(read(billing, stopped.subscription.id)).resolves.toMatchObject({
      status: 'expired',
    })
  })

  it('refuses a fallback plan that is not free in the same currency', async () => {
    const { billing } = await start()
    const paid = await payrollPlan(billing)
    const euro = await billing.subscriptions.createPlan({
      every: month,
      name: 'Free EUR',
      price: { amountMinor: 0, currency: 'EUR' },
      products: [{ key: 'payroll' }],
      visibility: 'public',
    })
    const hidden = await billing.subscriptions.createPlan({
      every: month,
      name: 'Hidden',
      price: xaf(0),
      products: [{ key: 'payroll' }],
      visibility: 'private',
    })

    await expect(proPlan(billing, { fallbackPlanId: paid.planId })).rejects.toMatchObject({
      code: 'FALLBACK_NOT_ALLOWED',
    })
    await expect(proPlan(billing, { fallbackPlanId: euro.planId })).rejects.toMatchObject({
      code: 'FALLBACK_NOT_ALLOWED',
    })
    const plan = await proPlan(billing)
    const { subscription } = await subscribe(billing, plan.planVersionId)
    await expect(
      billing.subscriptions.cancel({
        fallbackPlanId: hidden.planId,
        subscriptionId: subscription.id,
      }),
    ).rejects.toMatchObject({ code: 'FALLBACK_NOT_ALLOWED' })
  })
})

describe('free plans', () => {
  it('renews itself without anybody asking', async () => {
    const { billing, clock } = await start()
    const free = await freePlan(billing)
    const { subscription } = await subscribe(billing, free.planVersionId)

    clock.set('2027-02-01T00:00:01Z')
    await sweep(billing)

    await expect(read(billing, subscription.id)).resolves.toMatchObject({
      paidUntil: '2027-03-01T00:00:00.000Z',
      status: 'active',
    })
  })

  it('takes a paid subscriber at the end of the term', async () => {
    const app = await start()
    const { billing, clock } = app
    const free = await freePlan(billing)
    const plan = await proPlan(billing)
    const { period, subscription } = await subscribe(billing, plan.planVersionId)
    await pay(app, period)

    await billing.subscriptions.changePlan({
      at: 'period-end',
      planVersionId: free.planVersionId,
      subscriptionId: subscription.id,
    })
    await expect(rights(billing, 'employees')).resolves.toMatchObject({ limit: 50 })
    clock.set('2027-02-01T00:00:01Z')
    await sweep(billing)

    await expect(read(billing, subscription.id)).resolves.toMatchObject({
      planVersionId: free.planVersionId,
      status: 'active',
    })
    await expect(rights(billing, 'employees')).resolves.toMatchObject({ limit: 3 })
  })

  it('names one plan as the default for a new customer', async () => {
    const { billing } = await start()
    await expect(billing.subscriptions.getDefaultPlan({})).resolves.toBeNull()
    await proPlan(billing, { default: true })
    const free = await billing.subscriptions.createPlan({
      default: true,
      every: month,
      name: 'Free',
      price: xaf(0),
      products: [{ key: 'payroll' }],
      visibility: 'public',
    })

    await expect(billing.subscriptions.getDefaultPlan({})).resolves.toMatchObject({
      planId: free.planId,
    })
  })
})
