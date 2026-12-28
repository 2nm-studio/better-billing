import { afterEach, describe, expect, it } from 'vitest'
import type { App } from './subscriptions-fixtures.js'
import { acme, closeAll, eventNames, month, pay, start, xaf } from './subscriptions-fixtures.js'

afterEach(closeAll)

const products = [{ includes: { employees: { value: 50 } }, key: 'payroll' }]

const year = async (billing: App, name = 'Standard', price = 10_000, off = 20_000) =>
  await billing.subscriptions.createPlan({
    durations: [
      { count: 1 },
      {
        count: 12,
        ...(off > 0 && { discount: { amountMinor: off, type: 'fixed' as const } }),
        installments: [1, 3, 12],
      },
    ],
    every: month,
    name,
    price: xaf(price),
    products,
    visibility: 'public',
  })

/** Engagé sur un an en douze fois, la première échéance payée le 1er janvier. */
const committed = async () => {
  const app = await start()
  const plan = await year(app.billing)
  const { period, subscription } = await app.billing.subscriptions.subscribe({
    duration: 12,
    installments: 12,
    planVersionId: plan.planVersionId,
    subscriber: acme,
  })
  await pay(app, period)
  return { ...app, period, plan, subscriptionId: subscription.id }
}

/** Ouvre et paie les échéances suivantes, chacune à son échéance. */
const payNext = async (app: Awaited<ReturnType<typeof committed>>, count: number) => {
  const { subscriptionId } = app
  for (let index = 0; index < count; index += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: une échéance après l'autre
    const period = await app.billing.subscriptions.renew({ subscriptionId })
    await pay(app, period)
  }
}

const read = async (app: Awaited<ReturnType<typeof committed>>) =>
  await app.billing.subscriptions.get({ subscriptionId: app.subscriptionId })

describe('a duration paid in several times', () => {
  it('lists how many times it can be paid', async () => {
    const { billing } = await start()
    const plan = await year(billing)

    expect(plan.durations.map(({ installments }) => installments)).toStrictEqual([[1], [1, 3, 12]])
  })

  it('refuses a split that does not fall on whole rhythms', async () => {
    const { billing } = await start()

    await expect(
      billing.subscriptions.createPlan({
        durations: [{ count: 12, installments: [5] }],
        every: month,
        name: 'Broken',
        price: xaf(10_000),
        products,
        visibility: 'public',
      }),
    ).rejects.toMatchObject({ code: 'VALUE_INVALID' })
  })

  it('opens one month at a time, the remainder on the first', async () => {
    const app = await committed()

    expect(app.period).toMatchObject({
      amount: xaf(8337),
      installment: { index: 1, of: 12 },
    })
    await expect(read(app)).resolves.toMatchObject({
      commitment: { of: 12, paid: 1, paidMinor: 8337, remainingMinor: 91_663 },
      paidUntil: '2027-02-01T00:00:00.000Z',
    })
    await expect(
      app.billing.subscriptions.renew({ subscriptionId: app.subscriptionId }),
    ).resolves.toMatchObject({ amount: xaf(8333), installment: { index: 2, of: 12 } })
  })

  it('is refused where the plan does not sell it', async () => {
    const { billing } = await start()
    const plan = await year(billing)

    await expect(
      billing.subscriptions.subscribe({
        installments: 3,
        planVersionId: plan.planVersionId,
        subscriber: acme,
      }),
    ).rejects.toMatchObject({ code: 'INSTALLMENTS_NOT_SOLD' })
  })

  it('cuts access when an installment is not paid, and says what remains', async () => {
    const app = await committed()
    await payNext(app, 2)
    app.clock.set('2027-04-02T00:00:00Z')

    await app.billing.$runTask('subscriptions.endTerms')
    await app.billing.$runTask('subscriptions.endTerms')

    await expect(read(app)).resolves.toMatchObject({
      commitment: { paid: 3, remainingMinor: 74_997 },
      duePeriod: { installment: { index: 4, of: 12 } },
      status: 'expired',
    })
    const overdue = eventNames(await app.events()).filter(
      (name) => name === 'subscription.installment-overdue',
    )
    expect(overdue).toHaveLength(1)
  })

  it('gives the whole year to who pays late', async () => {
    const app = await committed()
    app.clock.set('2027-02-22T00:00:00Z')
    await payNext(app, 1)

    await expect(read(app)).resolves.toMatchObject({
      commitment: { paid: 2 },
      paidUntil: '2027-03-22T00:00:00.000Z',
    })
  })

  it('still owes what remains after a cancellation', async () => {
    const app = await committed()
    await app.billing.subscriptions.cancel({ subscriptionId: app.subscriptionId })

    await payNext(app, 11)

    await expect(read(app)).resolves.toMatchObject({
      commitment: { paid: 12, paidMinor: 100_000, remainingMinor: 0 },
    })
    await expect(
      app.billing.subscriptions.renew({ subscriptionId: app.subscriptionId }),
    ).rejects.toMatchObject({ code: 'SUBSCRIPTION_CANCELLED' })
  })

  it('starts a new commitment once every installment is paid', async () => {
    const app = await committed()
    await payNext(app, 11)

    await expect(
      app.billing.subscriptions.renew({ subscriptionId: app.subscriptionId }),
    ).resolves.toMatchObject({ amount: xaf(8337), installment: { index: 1, of: 12 } })
  })

  it('can be given up by the administration', async () => {
    const app = await committed()

    await expect(
      app.billing.subscriptions.endCommitment({ subscriptionId: app.subscriptionId }),
    ).resolves.toMatchObject({ commitment: null, duePeriod: null })
  })

  it('refuses a cheaper plan and takes a dearer one', async () => {
    const app = await committed()
    const cheaper = await year(app.billing, 'Light', 5000, 0)
    const dearer = await year(app.billing, 'Pro', 20_000, 0)
    const move = (planVersionId: string) =>
      app.billing.subscriptions.changePlan({ planVersionId, subscriptionId: app.subscriptionId })

    await expect(move(cheaper.planVersionId)).rejects.toMatchObject({ code: 'COMMITMENT_RUNNING' })
    const change = await move(dearer.planVersionId)
    expect(change).toMatchObject({
      creditMinor: 8337,
      installment: { index: 1, of: 12 },
    })
    await pay(app, change)

    await expect(read(app)).resolves.toMatchObject({
      commitment: { paid: 1, remainingMinor: 220_000 },
    })
  })

  it('waits for the last installment to schedule a change', async () => {
    const app = await committed()
    const dearer = await year(app.billing, 'Pro', 20_000, 0)
    const later = () =>
      app.billing.subscriptions.changePlan({
        at: 'period-end',
        planVersionId: dearer.planVersionId,
        subscriptionId: app.subscriptionId,
      })

    await expect(later()).rejects.toMatchObject({ code: 'COMMITMENT_RUNNING' })
    await payNext(app, 11)
    await expect(later()).resolves.toMatchObject({
      installment: { index: 1, of: 12 },
      kind: 'renewal',
    })
  })

  it('schedules a cheaper plan for the end of the commitment', async () => {
    const app = await committed()
    const cheaper = await year(app.billing, 'Light', 5000, 0)

    await expect(
      app.billing.subscriptions.scheduleChange({
        planVersionId: cheaper.planVersionId,
        subscriptionId: app.subscriptionId,
      }),
    ).resolves.toMatchObject({ scheduled: { duration: 12, installments: 12 } })
    await payNext(app, 11)

    const next = await app.billing.subscriptions.renew({ subscriptionId: app.subscriptionId })
    expect(next).toMatchObject({ installment: { index: 1, of: 12 } })
    expect(next.amount).toStrictEqual(xaf(5000))
    await pay(app, next)
    await expect(read(app)).resolves.toMatchObject({
      planVersionId: cheaper.planVersionId,
      scheduled: null,
    })
  })

  it('adds seats to a commitment, spread on what remains', async () => {
    const app = await start()
    const plan = await app.billing.subscriptions.createPlan({
      durations: [{ count: 12, installments: [12] }],
      every: month,
      name: 'Team',
      per: 'seat',
      price: xaf(1000),
      products: [
        { includes: { employees: { allocation: 'per-seat', value: 50 } }, key: 'payroll' },
      ],
      visibility: 'public',
    })
    const { period, subscription } = await app.billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 2,
      subscriber: acme,
    })
    await pay(app, period)
    const subscriptionId = subscription.id

    const seats = await app.billing.subscriptions.addSeats({ quantity: 1, subscriptionId })
    expect(seats.amount).toStrictEqual(xaf(1000))
    await pay(app, seats)

    await expect(app.billing.subscriptions.get({ subscriptionId })).resolves.toMatchObject({
      commitment: { paid: 1, paidMinor: 3000, remainingMinor: 33_000 },
      quantity: 3,
    })
    await expect(app.billing.subscriptions.renew({ subscriptionId })).resolves.toMatchObject({
      amount: xaf(3000),
      quantity: 3,
    })
  })
})
