import { afterEach, describe, expect, it } from 'vitest'
import { createBilling } from '../src/core/index.js'
import { noDatabase } from './fixtures.js'
import { testBilling } from './kit/index.js'
import { manual, paymentsPlugin } from './providers-fixtures.js'

const bruno = { id: 'bruno', type: 'user' }
const closers: (() => Promise<void>)[] = []

const start = async (states?: string[]) => {
  const kit = await testBilling({
    authorize: ({ caller }) => caller.id === 'bruno',
    plugins: [paymentsPlugin([manual('manual', states)])],
  })
  closers.push(kit.close)
  return kit
}

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

const confirm = (attemptId: string) =>
  new Request('http://localhost/api/billing/payments/manual/confirm', {
    body: JSON.stringify({ attemptId }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })

describe('provider functions', () => {
  it('are called under the owner and use what it lends', async () => {
    const { billing, events } = await start()
    const { attemptId } = await billing.payments.manual.declare({
      payer: 'bruno',
    })

    await expect(billing.payments.manual.confirm({ attemptId })).resolves.toStrictEqual({
      attemptId,
      state: 'confirmed',
    })
    await expect(events()).resolves.toMatchObject([
      {
        data: { attemptId, state: 'confirmed' },
        type: 'payments.attempt.moved.v1',
      },
    ])
  })

  it('never exposes a lent operation to the application', async () => {
    const { billing } = await start()

    expect(billing.payments).not.toHaveProperty('openAttempt')
    expect(billing.payments.manual).not.toHaveProperty('openAttempt')
    expect(billing.$registry.operations.has('payments.manual.confirm')).toBe(true)
  })

  it('follow their access rule, with $as and over HTTP', async () => {
    const { billing } = await start()
    const { attemptId } = await billing.payments.manual.declare({
      payer: 'bruno',
    })
    const awa = { id: 'awa', type: 'user' }

    await expect(billing.$as(awa).payments.manual.confirm({ attemptId })).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
    await expect(
      billing.$as(bruno).payments.manual.declare({ payer: 'bruno' }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    const answer = await billing.$handler(confirm(attemptId), { caller: bruno })
    expect(answer.status).toBe(200)
  })

  it('leave nothing behind when a lent operation fails', async () => {
    const { billing, events } = await start(['declared'])
    const { attemptId } = await billing.payments.manual.declare({
      payer: 'bruno',
    })

    await expect(billing.payments.manual.confirm({ attemptId })).rejects.toThrow(
      'manual has no state confirmed',
    )
    await expect(events()).resolves.toStrictEqual([])
  })

  it('give each instance its own functions', async () => {
    const kit = await testBilling({
      plugins: [paymentsPlugin([manual('manual'), manual('counter')])],
    })
    closers.push(kit.close)
    const { billing } = kit

    expect(
      Object.keys(billing.payments).toSorted((left, right) => left.localeCompare(right)),
    ).toStrictEqual(['counter', 'get', 'manual'])
  })

  it.each([
    ['SLOT_DETAILS_INVALID', [manual('manual', [])]],
    ['OPERATION_NAME_CONFLICT', [manual('get')]],
    ['SLOT_INSTANCE_DUPLICATE', [manual('manual'), manual('manual')]],
  ])('refuse %s at startup', (code, providers) => {
    expect(() =>
      createBilling({
        database: noDatabase,
        plugins: [paymentsPlugin(providers)],
      }),
    ).toThrow(expect.objectContaining({ code }))
  })
})
