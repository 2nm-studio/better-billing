import { afterAll, beforeAll, describe, expect, it as test } from 'vitest'
import { createBilling } from '../../src/core/index.js'
import { databases } from './databases.js'
import { suiteOptions } from './options.js'

const WRITERS = 8

const compose = (adapter: Awaited<ReturnType<(typeof databases)[number]['open']>>['adapter']) =>
  createBilling({ ...suiteOptions, database: adapter })

const dueFor = (id: string) => ({
  amountMinor: 30_000,
  currency: 'XAF',
  payer: { id: 'org-17', type: 'organization' },
  target: { id, type: 'invoice' },
})

const fulfilled = (results: readonly PromiseSettledResult<unknown>[]) =>
  results.filter(({ status }) => status === 'fulfilled').length

describe.each(databases)('payments with $name', ({ open }) => {
  let database: Awaited<ReturnType<typeof open>>
  let billing: ReturnType<typeof compose>

  beforeAll(async () => {
    database = await open()
    billing = compose(database.adapter)
  }, 60_000)
  afterAll(async () => {
    await database.close()
  })

  test('tells the whole story of a payment', async () => {
    const due = dueFor('inv_1')
    const first = await billing.payments.manual.declare({ ...due, reference: 'story-1' })
    await billing.payments.manual.reject({ attemptId: first.attemptId, note: 'not found' })
    const second = await billing.payments.manual.declare({ ...due, reference: 'story-2' })
    await billing.payments.manual.confirm({ attemptId: second.attemptId })

    await expect(billing.payments.get({ paymentId: first.paymentId })).resolves.toMatchObject({
      amountMinor: 30_000,
      attempts: [
        { history: [{ toStatus: 'declared' }, { toStatus: 'rejected' }], status: 'failed' },
        { history: [{ toStatus: 'declared' }, { toStatus: 'confirmed' }], status: 'succeeded' },
      ],
      status: 'succeeded',
    })
    await expect(
      billing.payments.list({ status: 'succeeded', target: due.target }),
    ).resolves.toHaveLength(1)
  })

  test('lets one of several simultaneous attempts run for a target', async () => {
    const due = dueFor('inv_2')
    const results = await Promise.allSettled(
      Array.from({ length: WRITERS }, (_, index) =>
        billing.payments.manual.declare({ ...due, reference: `race-${index}` }),
      ),
    )

    expect(fulfilled(results)).toBe(1)
    await expect(billing.payments.list({ target: due.target })).resolves.toHaveLength(1)
  })

  test('takes one of two simultaneous decisions', async () => {
    const due = dueFor('inv_3')
    const { attemptId, paymentId } = await billing.payments.manual.declare({
      ...due,
      reference: 'decision',
    })
    const results = await Promise.allSettled([
      billing.payments.manual.confirm({ attemptId }),
      billing.payments.manual.reject({ attemptId, note: 'no' }),
    ])
    const payment = await billing.payments.get({ paymentId })

    expect(fulfilled(results)).toBe(1)
    expect(payment?.attempts[0]?.history).toHaveLength(2)
  })
})
