import { afterEach, describe, expect, it } from 'vitest'
import { createBilling } from '../src/core/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { noDatabase } from './fixtures.js'
import type { TestEvent } from './kit/index.js'
import { testBilling, testClock } from './kit/index.js'

const bruno = { id: 'org-17', type: 'organization' }
const invoice = { id: 'inv_42', type: 'invoice' }
const due = { amountMinor: 30_000, currency: 'XAF', payer: bruno, target: invoice }

const closers: (() => Promise<void>)[] = []

const start = async () => {
  const kit = await testBilling({
    authorize: ({ action, caller }) => caller.id === 'awa' || action === 'payments.declare',
    clock: testClock('2026-12-24T10:00:00Z'),
    plugins: [
      payments({
        providers: [
          manualProvider({
            currencyPolicy: { currencies: ['XAF'], mode: 'allow' },
            instructions: ({ amountMinor, currency }) => ({
              format: 'text',
              value: `${amountMinor} ${currency}`,
            }),
          }),
          manualProvider({ id: 'counter' }),
        ],
      }),
    ],
  })
  closers.push(kit.close)
  return kit
}

const types = (events: readonly TestEvent[]) =>
  events.map(({ type }) => type.replace('billing.payment.', '').replace('.v1', ''))

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

describe('the manual provider', () => {
  it('keeps every try of Bruno until Awa confirms one', async () => {
    const { billing, events } = await start()
    const first = await billing.payments.manual.declare({ ...due, reference: 'MP-1532' })
    await billing.payments.manual.reject({ attemptId: first.attemptId, note: 'not found' })

    await expect(billing.payments.get({ paymentId: first.paymentId })).resolves.toMatchObject({
      status: 'initiated',
    })

    const second = await billing.payments.manual.declare({ ...due, reference: 'MP-1607' })
    await billing.payments.manual.confirm({ attemptId: second.attemptId })
    const payment = await billing.payments.get({ paymentId: first.paymentId })

    expect(second.paymentId).toBe(first.paymentId)
    expect(payment).toMatchObject({
      attempts: [
        {
          history: [{ toStatus: 'declared' }, { note: 'not found', toStatus: 'rejected' }],
          providerStatus: 'rejected',
          status: 'failed',
        },
        {
          history: [{ toStatus: 'declared' }, { fromStatus: 'declared', toStatus: 'confirmed' }],
          status: 'succeeded',
        },
      ],
      decidedAt: '2026-12-24T10:00:00.000Z',
      status: 'succeeded',
    })
    expect(types(await events())).toStrictEqual([
      'processing',
      'attempt_failed',
      'processing',
      'succeeded',
    ])
  })

  it('records cash at once, without a reference', async () => {
    const { billing, events } = await start()
    const recorded = await billing.payments.manual.record(due)

    expect(recorded.status).toBe('succeeded')
    await expect(events()).resolves.toMatchObject([
      {
        data: { amountMinor: 30_000, provider: 'manual', target: invoice },
        subject: `payment/${recorded.paymentId}`,
        type: 'billing.payment.succeeded.v1',
      },
    ])
  })

  it('accepts several succeeded payments for one target', async () => {
    const { billing } = await start()
    await billing.payments.manual.record({ ...due, amountMinor: 10_000 })
    await billing.payments.manual.record({ ...due, amountMinor: 20_000 })

    await expect(billing.payments.list({ target: invoice })).resolves.toHaveLength(2)
    await expect(billing.payments.list({ status: 'failed' })).resolves.toStrictEqual([])
    await expect(billing.payments.list({ limit: 1, payer: bruno })).resolves.toHaveLength(1)
  })

  it('replaces the open payment when the amount changes', async () => {
    const { billing, events } = await start()
    const first = await billing.payments.manual.declare({ ...due, reference: 'A' })
    await billing.payments.manual.reject({ attemptId: first.attemptId, note: 'short' })
    const second = await billing.payments.manual.declare({
      ...due,
      amountMinor: 25_000,
      reference: 'B',
    })

    expect(second.paymentId).not.toBe(first.paymentId)
    await expect(billing.payments.get({ paymentId: first.paymentId })).resolves.toMatchObject({
      status: 'failed',
    })
    expect(types(await events())).toStrictEqual([
      'processing',
      'attempt_failed',
      'failed',
      'processing',
    ])
  })

  it('lets one attempt at a time run for a target, whatever the instance', async () => {
    const { billing } = await start()
    await billing.payments.manual.declare({ ...due, reference: 'A' })

    await expect(billing.payments.counter.record(due)).rejects.toMatchObject({
      code: 'ATTEMPT_IN_PROGRESS',
    })
  })

  it('counts a reference once per instance, failed attempts aside', async () => {
    const { billing } = await start()
    const first = await billing.payments.manual.declare({ ...due, reference: 'A' })
    const other = { ...due, target: { id: 'inv_43', type: 'invoice' } }

    await expect(
      billing.payments.manual.declare({ ...other, reference: 'A' }),
    ).rejects.toMatchObject({ code: 'REFERENCE_USED' })
    await billing.payments.counter.record({ ...other, reference: 'A' })
    await billing.payments.manual.reject({ attemptId: first.attemptId, note: 'typo' })
    await expect(
      billing.payments.manual.declare({ ...due, reference: 'A' }),
    ).resolves.toMatchObject({ status: 'processing' })
  })

  it('never changes a decided attempt', async () => {
    const { billing } = await start()
    const { attemptId } = await billing.payments.manual.declare({ ...due, reference: 'A' })
    await billing.payments.manual.confirm({ attemptId })

    await expect(billing.payments.manual.reject({ attemptId, note: 'late' })).rejects.toMatchObject(
      { code: 'TRANSITION_REFUSED' },
    )
    await expect(billing.payments.counter.confirm({ attemptId })).rejects.toMatchObject({
      code: 'ATTEMPT_UNKNOWN',
    })
  })

  it('writes nothing for a refused currency', async () => {
    const { billing, events } = await start()

    await expect(billing.payments.manual.record({ ...due, currency: 'EUR' })).rejects.toMatchObject(
      { code: 'CURRENCY_REFUSED' },
    )
    await expect(
      billing.payments.counter.record({ ...due, currency: 'ZZZ' }),
    ).rejects.toMatchObject({ code: 'CURRENCY_REFUSED' })
    await expect(billing.payments.list({})).resolves.toStrictEqual([])
    await expect(events()).resolves.toStrictEqual([])
  })

  it('gives the instructions of the application, or none', async () => {
    const { billing } = await start()
    const asked = { amountMinor: 30_000, currency: 'XAF', payer: bruno }

    await expect(billing.payments.manual.instructions(asked)).resolves.toStrictEqual({
      format: 'text',
      value: '30000 XAF',
    })
    await expect(billing.payments.counter.instructions(asked)).resolves.toBeNull()
  })

  it('lets a payer declare and read, but not validate', async () => {
    const { billing } = await start()
    const caller = { id: 'bruno', type: 'user' }
    const { attemptId } = await billing.$as(caller).payments.manual.declare({
      ...due,
      reference: 'A',
    })

    await expect(billing.$as(caller).payments.manual.confirm({ attemptId })).rejects.toMatchObject({
      code: 'ACCESS_DENIED',
    })
    await billing.$as({ id: 'awa', type: 'user' }).payments.manual.confirm({ attemptId })
  })

  it('refuses two instances of the same name at startup', () => {
    expect(() =>
      createBilling({
        database: noDatabase,
        plugins: [payments({ providers: [manualProvider(), manualProvider()] })],
      }),
    ).toThrow(expect.objectContaining({ code: 'SLOT_INSTANCE_DUPLICATE' }))
  })
})

describe('counting payments', () => {
  it('counts them by status', async () => {
    const { billing } = await start()
    await billing.payments.manual.declare({ ...due, reference: 'A' })

    await expect(billing.payments.statusCounts({})).resolves.toStrictEqual([
      { count: 1, status: 'processing' },
    ])
  })
})
