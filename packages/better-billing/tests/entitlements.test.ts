import { afterEach, describe, expect, it } from 'vitest'
import type { App } from './subscriptions-fixtures.js'
import {
  acme,
  closeAll,
  other,
  pay,
  payrollPlan,
  staff,
  start,
  studioPlan,
} from './subscriptions-fixtures.js'

afterEach(closeAll)

const awa = { id: 'awa', type: 'user' }
const bruno = { id: 'bruno', type: 'user' }
const chloe = { id: 'chloe', type: 'user' }

const studio = async (quantity: number, seats?: Parameters<typeof studioPlan>[1], at?: string) => {
  const app = await start(at)
  const plan = await studioPlan(app.billing, seats)
  const { period, subscription } = await app.billing.subscriptions.subscribe({
    planVersionId: plan.planVersionId,
    quantity,
    subscriber: acme,
  })
  await pay(app, period)
  const [pool] = await app.billing.entitlements.listSeatPools({ customer: acme })
  if (!pool) {
    throw new Error('no seat pool')
  }
  return { ...app, plan, poolId: pool.id, subscription }
}

const who = (beneficiary: { id: string; type: string }, feature?: string) => ({
  beneficiary,
  customer: acme,
  feature,
  product: 'studio',
})

const use = (
  billing: App,
  beneficiary: { id: string; type: string },
  feature: string,
  amount: number,
  operationKey: string,
) => billing.entitlements.consume({ ...who(beneficiary), amount, feature, operationKey })

describe('access and seats', () => {
  it('gives a product to whoever holds a seat, within the seats bought', async () => {
    const { billing, poolId } = await studio(2)
    await expect(billing.entitlements.check(who(awa))).resolves.toMatchObject({ allowed: false })

    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    await billing.entitlements.assignSeat({ beneficiary: bruno, poolId })
    await expect(billing.entitlements.check(who(awa))).resolves.toMatchObject({ allowed: true })
    await expect(
      billing.entitlements.assignSeat({ beneficiary: chloe, poolId }),
    ).rejects.toMatchObject({ code: 'NO_SEAT_AVAILABLE' })
    await expect(
      billing.entitlements.assignSeat({ beneficiary: awa, poolId }),
    ).rejects.toMatchObject({ code: 'ALREADY_SEATED' })
    await expect(billing.entitlements.listSeatPools({ customer: acme })).resolves.toMatchObject([
      { products: ['studio'], size: 2, used: 2 },
    ])
  })

  it('fills automatic seats with the list given by the application', async () => {
    const { billing } = await studio(3, { assignment: 'automatic', reassignment: 'free' })
    const given = billing.entitlements.setBeneficiaries({ beneficiaries: staff, customer: acme })
    await expect(given).resolves.toStrictEqual({ seated: staff, waiting: [] })
    // La même personne une seconde fois : rien ne change.
    await billing.entitlements.setBeneficiary({ beneficiary: awa, customer: acme })
    await billing.entitlements.setBeneficiary({ beneficiary: chloe, customer: acme })
    await expect(billing.entitlements.listSeatPools({ customer: acme })).resolves.toMatchObject([
      { size: 3, used: 3 },
    ])
  })

  it('keeps a list given before the payment, and seats who was waiting', async () => {
    const app = await start()
    const plan = await studioPlan(app.billing, { assignment: 'automatic', reassignment: 'free' })
    const early = await app.billing.entitlements.setBeneficiaries({
      beneficiaries: [awa, bruno, chloe],
      customer: acme,
    })
    expect(early).toStrictEqual({ seated: [], waiting: [awa, bruno, chloe] })
    const { period } = await app.billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 2,
      subscriber: acme,
    })
    await pay(app, period)
    await expect(app.billing.entitlements.check(who(bruno))).resolves.toMatchObject({
      allowed: true,
    })
    await expect(app.billing.entitlements.check(who(chloe))).resolves.toMatchObject({
      allowed: false,
    })

    await app.billing.entitlements.removeBeneficiary({ beneficiary: awa, customer: acme })
    await app.billing.entitlements.removeBeneficiary({ beneficiary: awa, customer: acme })
    await expect(app.billing.entitlements.check(who(awa))).resolves.toMatchObject({
      allowed: false,
    })
    // La place libérée revient à la personne qui attendait.
    await expect(app.billing.entitlements.check(who(chloe))).resolves.toMatchObject({
      allowed: true,
    })
  })

  it('says whose seat stays locked until the end of the period', async () => {
    const { billing } = await studio(1, { assignment: 'automatic', reassignment: 'period-end' })
    await billing.entitlements.setBeneficiary({ beneficiary: awa, customer: acme })
    await expect(
      billing.entitlements.removeBeneficiaries({ beneficiaries: [awa], customer: acme }),
    ).resolves.toStrictEqual({ locked: [awa] })
    await expect(billing.entitlements.check(who(awa))).resolves.toMatchObject({ allowed: true })
  })

  it('keeps a seat until the end of the period when the plan says so', async () => {
    const { billing, poolId } = await studio(1, {
      assignment: 'manual',
      reassignment: 'period-end',
    })
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    await expect(
      billing.entitlements.releaseSeat({ beneficiary: awa, poolId }),
    ).rejects.toMatchObject({ code: 'SEAT_LOCKED' })
  })
})

describe('limits', () => {
  it('gives each seat its own share and does not refill a passed seat', async () => {
    const { billing, poolId } = await studio(2)
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    await billing.entitlements.assignSeat({ beneficiary: bruno, poolId })
    await use(billing, awa, 'credits', 15_000, 'gen-1')

    await expect(billing.entitlements.check(who(bruno, 'credits'))).resolves.toMatchObject({
      remaining: 20_000,
    })
    await billing.entitlements.releaseSeat({ beneficiary: awa, poolId })
    await billing.entitlements.assignSeat({ beneficiary: chloe, poolId })
    await expect(billing.entitlements.check(who(chloe, 'credits'))).resolves.toMatchObject({
      limit: 20_000,
      remaining: 5000,
      used: 15_000,
    })
  })

  it('shares a pool that follows the seats bought', async () => {
    const { billing, poolId } = await studio(5)
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    await billing.entitlements.assignSeat({ beneficiary: bruno, poolId })
    await use(billing, awa, 'storage', 5000, 'file-1')

    await expect(billing.entitlements.check(who(bruno, 'storage'))).resolves.toMatchObject({
      limit: 5120,
      remaining: 120,
    })
    await expect(use(billing, bruno, 'storage', 200, 'file-2')).rejects.toMatchObject({
      code: 'LIMIT_REACHED',
    })
    await billing.entitlements.release({ operationKey: 'file-1' })
    await expect(billing.entitlements.check(who(bruno, 'storage'))).resolves.toMatchObject({
      remaining: 5120,
    })
  })

  it('never gives the last unit twice and counts a replay once', async () => {
    const { billing } = await studio(1)
    const take = (operationKey: string, amount = 3) =>
      billing.entitlements.consume({
        amount,
        beneficiary: acme,
        customer: acme,
        feature: 'projects',
        operationKey,
        product: 'studio',
      })
    const both = await Promise.allSettled([take('a'), take('b')])
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])

    await take('c', 2)
    await take('c', 2)
    await expect(take('c', 1)).rejects.toMatchObject({ code: 'OPERATION_CONFLICT' })
    await expect(
      billing.entitlements.check({
        beneficiary: acme,
        customer: acme,
        feature: 'projects',
        product: 'studio',
      }),
    ).resolves.toMatchObject({ allowed: false, limit: 5, remaining: 0, used: 5 })
  })

  it('reserves, then keeps only what was used', async () => {
    const { billing, poolId } = await studio(1)
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    const hold = { ...who(awa), amount: 600, feature: 'credits', operationKey: 'rec-1' }
    await billing.entitlements.reserve(hold)
    await expect(
      billing.entitlements.confirm({ amount: 601, operationKey: 'rec-1' }),
    ).rejects.toMatchObject({ code: 'AMOUNT_TOO_HIGH' })
    await billing.entitlements.confirm({ amount: 230, operationKey: 'rec-1' })
    await expect(billing.entitlements.check(who(awa, 'credits'))).resolves.toMatchObject({
      used: 230,
    })
    await expect(billing.entitlements.release({ operationKey: 'rec-1' })).rejects.toMatchObject({
      code: 'OPERATION_CONFLICT',
    })
  })
})

describe('over time', () => {
  it('keeps seats and capacity at a renewal and resets consumables', async () => {
    const app = await studio(1)
    const { billing, poolId, subscription } = app
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    await use(billing, awa, 'storage', 100, 'file-1')
    await use(billing, awa, 'credits', 100, 'gen-1')
    app.clock.set('2027-01-20T00:00:00Z')
    await pay(app, await billing.subscriptions.renew({ subscriptionId: subscription.id }))

    app.clock.set('2027-02-05T00:00:00Z')
    await expect(billing.entitlements.check(who(awa, 'storage'))).resolves.toMatchObject({
      used: 100,
    })
    await expect(billing.entitlements.check(who(awa, 'credits'))).resolves.toMatchObject({
      remaining: 20_000,
    })

    app.clock.set('2027-03-05T00:00:00Z')
    await expect(billing.entitlements.check(who(awa))).resolves.toMatchObject({ allowed: false })
  })

  it('adds seats for the rest of the period only', async () => {
    const app = await studio(1)
    const { billing, subscription } = app
    app.clock.set('2027-01-31T00:00:00Z')
    await pay(
      app,
      await billing.subscriptions.addSeats({ quantity: 10, subscriptionId: subscription.id }),
    )
    await expect(billing.entitlements.listSeatPools({ customer: acme })).resolves.toMatchObject([
      { size: 11 },
    ])
    const [pool] = await billing.entitlements.listSeatPools({ customer: acme })
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId: pool?.id ?? '' })
    await billing.entitlements.assignSeat({ beneficiary: bruno, poolId: pool?.id ?? '' })
    await expect(billing.entitlements.check(who(bruno, 'credits'))).resolves.toMatchObject({
      limit: 645,
    })
    await expect(billing.entitlements.check(who(bruno, 'storage'))).resolves.toMatchObject({
      limit: 11_264,
    })
  })

  it('leaves the fixed pool as it was when seats are added', async () => {
    const app = await studio(1)
    const { billing, poolId, subscription } = app
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    await pay(
      app,
      await billing.subscriptions.addSeats({ quantity: 2, subscriptionId: subscription.id }),
    )

    await expect(billing.entitlements.check(who(awa, 'projects'))).resolves.toMatchObject({
      limit: 5,
    })
  })
})

describe('seats confirmed late', () => {
  const fifteen = async (confirmedAt: string) => {
    const app = await studio(5, undefined, '2027-04-01T00:00:00Z')
    const { billing, poolId, subscription } = app
    app.clock.set('2027-04-21T00:00:00Z')
    const supplement = await billing.subscriptions.addSeats({
      quantity: 10,
      subscriptionId: subscription.id,
    })
    app.clock.set(confirmedAt)
    await pay(app, supplement)
    // Awa prend la première place, Bruno la sixième : une ancienne, une nouvelle.
    await ['awa', 'x2', 'x3', 'x4', 'x5', 'bruno'].reduce(async (taken, id) => {
      await taken
      await billing.entitlements.assignSeat({ beneficiary: { id, type: 'user' }, poolId })
    }, Promise.resolve())
    const limit = async (beneficiary: { id: string; type: string }, feature: string) => {
      const found = await billing.entitlements.check(who(beneficiary, feature))
      return found.limit
    }
    return { ...app, limit }
  }

  it('keeps what the first seats have and gives the new ones their days', async () => {
    const { clock, limit } = await fifteen('2027-04-26T00:00:00Z')

    await expect(limit(awa, 'credits')).resolves.toBe(20_000)
    await expect(limit(bruno, 'credits')).resolves.toBe(3333)
    await expect(limit(awa, 'projects')).resolves.toBe(5)
    await expect(limit(awa, 'storage')).resolves.toBe(15_360)

    // Les jours au-delà du 1er mai : 3 j 8 h sur les 31 de mai.
    clock.set('2027-05-02T00:00:00Z')
    await expect(limit(awa, 'credits')).resolves.toBe(2150)
    await expect(limit(bruno, 'credits')).resolves.toBe(2150)
  })

  it('opens every seat again when the term had passed', async () => {
    const { limit } = await fifteen('2027-05-10T00:00:00Z')

    // 6 j 16 h sur une fenêtre de 31 jours.
    await expect(limit(awa, 'credits')).resolves.toBe(4301)
    await expect(limit(bruno, 'credits')).resolves.toBe(4301)
    await expect(limit(awa, 'projects')).resolves.toBe(5)
    await expect(limit(awa, 'storage')).resolves.toBe(15_360)
  })
})

describe('reading and granting', () => {
  it('lets the latest value win', async () => {
    const { billing, clock } = await start()
    await billing.catalog.addFeature({ key: 'support', productKey: 'studio', type: 'value' })
    const give = (value: string, key: string) =>
      billing.entitlements.grant({
        customer: acme,
        feature: 'support',
        key,
        product: 'studio',
        value,
      })
    await give('8 h', 'first')
    clock.set('2027-01-02T00:00:00Z')
    await give('4 h', 'second')

    await expect(
      billing.entitlements.check({
        beneficiary: acme,
        customer: acme,
        feature: 'support',
        product: 'studio',
      }),
    ).resolves.toMatchObject({ allowed: true, value: '4 h' })
  })

  it('keeps the pool for those who hold a seat', async () => {
    const { billing, poolId } = await studio(2)
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })

    await expect(billing.entitlements.check(who(bruno, 'storage'))).resolves.toMatchObject({
      allowed: false,
    })
    await expect(use(billing, bruno, 'storage', 1, 'file-1')).rejects.toMatchObject({
      code: 'NOT_ENTITLED',
    })
    await expect(
      billing.entitlements.check({
        beneficiary: acme,
        customer: acme,
        feature: 'storage',
        product: 'studio',
      }),
    ).resolves.toMatchObject({ allowed: true, limit: 2048 })
  })

  it('tells what a customer has and has used', async () => {
    const { billing, poolId } = await studio(1)
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId })
    await use(billing, awa, 'credits', 350, 'gen-1')

    const { rows } = await billing.entitlements.list({ beneficiary: awa, customer: acme })
    expect(rows).toContainEqual(
      expect.objectContaining({
        feature: 'credits',
        limit: 20_000,
        product: 'studio',
        remaining: 19_650,
        used: 350,
      }),
    )
    await expect(
      billing.entitlements.listConsumptions({ beneficiary: acme, customer: acme }),
    ).resolves.toMatchObject({
      rows: [{ amount: 350, beneficiary: awa, feature: 'credits', status: 'used' }],
      total: 1,
    })
  })

  it('adds a manual grant to what the plan gives, and takes it back', async () => {
    const app = await start()
    const { billing } = app
    const plan = await payrollPlan(billing)
    const { period } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      subscriber: acme,
    })
    await pay(app, period)
    const ask = { beneficiary: acme, customer: acme, feature: 'employees', product: 'payroll' }
    const given = {
      customer: acme,
      feature: 'employees',
      key: 'gift-1',
      product: 'payroll',
      value: 5,
    }
    const { grantId } = await billing.entitlements.grant(given)
    await billing.entitlements.grant(given)

    await expect(billing.entitlements.check(ask)).resolves.toMatchObject({ limit: 55 })
    await billing.entitlements.revoke({ grantId })
    await expect(billing.entitlements.check(ask)).resolves.toMatchObject({ limit: 50 })
    await expect(
      billing.entitlements.check({
        beneficiary: acme,
        customer: acme,
        feature: 'stamp',
        product: 'payroll',
      }),
    ).resolves.toMatchObject({ allowed: true })
  })

  it('shows the rights of a customer to that customer only', async () => {
    const { billing } = await studio(1)
    await expect(
      billing.$as(other).entitlements.list({ beneficiary: acme, customer: acme }),
    ).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
    await expect(
      billing.$as(acme).entitlements.list({ beneficiary: acme, customer: acme }),
    ).resolves.toBeDefined()
  })
})
