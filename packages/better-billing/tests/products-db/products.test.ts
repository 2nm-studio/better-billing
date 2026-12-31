import { afterAll, beforeAll, describe, expect, it as test } from 'vitest'
import { createBilling } from '../../src/core/index.js'
import { databases } from './databases.js'
import { suiteOptions } from './options.js'

const WRITERS = 8
const acme = { id: 'org-1', type: 'company' }
const month = { count: 1, unit: 'month' } as const

const compose = (adapter: Awaited<ReturnType<(typeof databases)[number]['open']>>['adapter']) =>
  createBilling({
    ...suiteOptions,
    advanced: { clock: () => clock },
    database: adapter,
  })

/** L'heure des deux histoires : réelle jusqu'à ce qu'une histoire en fixe une. */
let clock = new Date()
const at = (instant: string) => {
  clock = new Date(instant)
}

const fulfilled = (results: readonly PromiseSettledResult<unknown>[]) =>
  results.filter(({ status }) => status === 'fulfilled').length

const many = <Result>(call: (index: number) => Promise<Result>) =>
  Promise.allSettled(Array.from({ length: WRITERS }, (_, index) => call(index)))

describe.each(databases)('products, subscriptions and rights with $name', ({ open }) => {
  let database: Awaited<ReturnType<typeof open>>
  let billing: ReturnType<typeof compose>

  beforeAll(async () => {
    database = await open()
    billing = compose(database.adapter)
  }, 60_000)
  afterAll(async () => {
    await database.close()
  })

  test('tells the whole story, from the product to the last unit', async () => {
    await billing.catalog.createProduct({ key: 'studio', kind: 'service', name: 'Studio' })
    await billing.catalog.addFeature({ key: 'credits', productKey: 'studio', type: 'consumable' })
    await billing.catalog.addFeature({ key: 'storage', productKey: 'studio', type: 'capacity' })
    await billing.catalog.publishProduct({ key: 'studio' })
    const plan = await billing.subscriptions.createPlan({
      every: month,
      name: 'Studio Pro',
      per: 'seat',
      price: { amountMinor: 20_000, currency: 'XAF' },
      products: [
        {
          includes: {
            credits: { allocation: 'per-seat-pooled', reset: 'month', value: 5 },
            storage: { allocation: 'per-seat', value: 10 },
          },
          key: 'studio',
        },
      ],
      visibility: 'public',
    })
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 2,
      subscriber: acme,
    })
    const { attemptId } = await billing.payments.manual.declare({
      ...period.amount,
      payer: acme,
      reference: period.id,
      target: { id: period.id, type: 'subscription-period' },
    })
    await billing.payments.manual.confirm({ attemptId })
    await billing.$processEvents()

    const [pool] = await billing.entitlements.listSeatPools({ customer: acme })
    const poolId = pool?.id ?? ''
    const seated = await many((index) =>
      billing.entitlements.assignSeat({ beneficiary: { id: `u${index}`, type: 'user' }, poolId }),
    )
    expect(fulfilled(seated)).toBe(2)
    const [seatedPool] = await billing.entitlements.listSeatPools({ customer: acme })
    const beneficiary = seatedPool?.holders[0]?.beneficiary ?? acme

    const taken = await many((index) =>
      billing.entitlements.consume({
        amount: 3,
        beneficiary,
        customer: acme,
        feature: 'credits',
        operationKey: `op-${index}`,
        product: 'studio',
      }),
    )
    expect(fulfilled(taken)).toBe(3)
    await expect(
      billing.entitlements.check({
        beneficiary,
        customer: acme,
        feature: 'credits',
        product: 'studio',
      }),
    ).resolves.toMatchObject({ limit: 10, remaining: 1, used: 9 })

    const renewed = await many(() =>
      billing.subscriptions.renew({ subscriptionId: subscription.id }),
    )
    expect(fulfilled(renewed)).toBe(1)
    await expect(billing.subscriptions.list({ subscriber: acme })).resolves.toMatchObject({
      rows: [{ quantity: 2, status: 'active' }],
      total: 1,
    })
  }, 60_000)

  test('pushes the rights to the new due date when seats are confirmed late', async () => {
    const lab = { id: 'org-late', type: 'company' }
    const awa = { id: 'late-awa', type: 'user' }
    const settle = async (due: {
      amount: { amountMinor: number; currency: string }
      id: string
    }) => {
      const { attemptId } = await billing.payments.manual.declare({
        ...due.amount,
        payer: lab,
        reference: due.id,
        target: { id: due.id, type: 'subscription-period' },
      })
      await billing.payments.manual.confirm({ attemptId })
      await billing.$processEvents()
    }
    at('2027-04-01T00:00:00Z')
    await billing.catalog.createProduct({ key: 'lab', kind: 'service', name: 'Lab' })
    await billing.catalog.addFeature({ key: 'credits', productKey: 'lab', type: 'consumable' })
    await billing.catalog.publishProduct({ key: 'lab' })
    const plan = await billing.subscriptions.createPlan({
      every: month,
      name: 'Lab Pro',
      per: 'seat',
      price: { amountMinor: 20_000, currency: 'XAF' },
      products: [
        {
          includes: { credits: { allocation: 'per-seat', reset: 'month', value: 20_000 } },
          key: 'lab',
        },
      ],
      visibility: 'public',
    })
    const { period, subscription } = await billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 5,
      subscriber: lab,
    })
    await settle(period)

    at('2027-04-21T00:00:00Z')
    const supplement = await billing.subscriptions.addSeats({
      quantity: 10,
      subscriptionId: subscription.id,
    })
    at('2027-04-26T00:00:00Z')
    await settle(supplement)

    await expect(
      billing.subscriptions.get({ subscriptionId: subscription.id }),
    ).resolves.toMatchObject({ paidUntil: '2027-05-04T08:00:00.000Z', quantity: 15 })
    const pools = await billing.entitlements.listSeatPools({ customer: lab })
    await billing.entitlements.assignSeat({ beneficiary: awa, poolId: pools[0]?.id ?? '' })
    // Le 2 mai, l'ancienne échéance est passée : seul un droit prolongé répond.
    at('2027-05-02T00:00:00Z')
    await expect(
      billing.entitlements.check({
        beneficiary: awa,
        customer: lab,
        feature: 'credits',
        product: 'lab',
      }),
    ).resolves.toMatchObject({ limit: 2150 })
  }, 60_000)
})
