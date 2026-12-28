import { afterEach, describe, expect, it } from 'vitest'
import { acme, closeAll, pay, payrollPlan, start } from './subscriptions-fixtures.js'

afterEach(closeAll)

const awa = { id: 'awa', type: 'user' }
const base = { beneficiary: acme, customer: acme, feature: 'employees', product: 'payroll' }

/** Acme a deux abonnements qui donnent chacun 50 employés ; le second quinze jours plus tard. */
const two = async () => {
  const app = await start()
  const open = async (name: string) => {
    const plan = await payrollPlan(app.billing, 50_000, name)
    const { period, subscription } = await app.billing.subscriptions.subscribe({
      planVersionId: plan.planVersionId,
      quantity: 1,
      subscriber: acme,
    })
    await pay(app, period)
    return subscription.id
  }
  const first = await open('RH')
  app.clock.set('2027-01-16T00:00:00.000Z')
  const second = await open('Extra')
  return { ...app, first, second }
}

const hire = (amount: number, operationKey: string) => ({ ...base, amount, operationKey })

describe('rights, subscription by subscription', () => {
  it('requires who uses, on every read and take', async () => {
    const { billing } = await two()
    const incomplete = { customer: acme, feature: 'employees', product: 'payroll' }
    // @ts-expect-error beneficiary is required
    await expect(billing.entitlements.check(incomplete)).rejects.toThrow()
    // @ts-expect-error beneficiary is required
    await expect(billing.entitlements.list({ customer: acme })).rejects.toThrow()
  })

  it('adds up every subscription, or reads one alone', async () => {
    const { billing, first, second } = await two()
    await billing.entitlements.consume(hire(70, 'a'))

    await expect(billing.entitlements.check(base)).resolves.toMatchObject({
      limit: 100,
      remaining: 30,
      used: 70,
    })
    // La prise commence par ce qui expire le premier.
    await expect(
      billing.entitlements.check({ ...base, subscriptionId: first }),
    ).resolves.toMatchObject({ limit: 50, remaining: 0, used: 50 })
    await expect(
      billing.entitlements.list({ beneficiary: acme, customer: acme, subscriptionId: second }),
    ).resolves.toMatchObject({
      rows: expect.arrayContaining([expect.objectContaining({ used: 20 })]),
    })
  })

  it('takes from the named subscription only', async () => {
    const { billing, first, second } = await two()
    await billing.entitlements.consume({ ...hire(10, 'b'), subscriptionId: second })

    await expect(
      billing.entitlements.check({ ...base, subscriptionId: first }),
    ).resolves.toMatchObject({ used: 0 })
    await expect(
      billing.entitlements.consume({ ...hire(41, 'c'), subscriptionId: second }),
    ).rejects.toMatchObject({ code: 'LIMIT_REACHED' })
    await expect(
      billing.entitlements.listConsumptions({ beneficiary: acme, customer: acme }),
    ).resolves.toMatchObject({ rows: [{ subscriptionId: second }], total: 1 })
    await expect(
      billing.entitlements.listConsumptions({
        beneficiary: acme,
        customer: acme,
        subscriptionId: first,
      }),
    ).resolves.toMatchObject({ total: 0 })
  })

  it('keeps what an ended subscription counted in the total until it is given back', async () => {
    const { billing, clock, first } = await two()
    await billing.entitlements.consume({ ...hire(30, 'd'), subscriptionId: first })
    clock.set('2027-02-05T00:00:00.000Z')

    await expect(billing.entitlements.check(base)).resolves.toMatchObject({
      limit: 50,
      remaining: 20,
      used: 30,
    })
    await expect(billing.entitlements.consume(hire(21, 'e'))).rejects.toMatchObject({
      code: 'LIMIT_REACHED',
    })
    await billing.entitlements.release({ operationKey: 'd' })
    await expect(billing.entitlements.check(base)).resolves.toMatchObject({ remaining: 50 })
  })

  it('lets a client act for itself and still record a person', async () => {
    const { billing } = await two()
    await billing.entitlements.consume({ ...hire(1, 'f'), beneficiary: awa })
    await billing.entitlements.consume(hire(1, 'g'))

    await expect(
      billing.entitlements.listConsumptions({ beneficiary: acme, customer: acme }),
    ).resolves.toMatchObject({ total: 2 })
    await expect(
      billing.entitlements.listConsumptions({ beneficiary: awa, customer: acme }),
    ).resolves.toMatchObject({ total: 1 })
  })
})
