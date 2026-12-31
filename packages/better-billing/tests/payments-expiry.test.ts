/** Expiration des tentatives et succès tardif (BB-45). */
import { afterEach, describe, expect, it } from 'vitest'
import { notchPayProvider } from '../../notchpay/src/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { testBilling, testClock } from './kit/index.js'

const awa = { id: 'awa', type: 'patient' }
const order = { id: 'order-7', type: 'order' }
const due = { amountMinor: 25_000, currency: 'XAF', payer: awa, target: order }
const NOW = '2026-12-24T10:00:00Z'

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const manual = async (expiresAfterMinutes?: number) => {
  const clock = testClock(NOW)
  const kit = await testBilling({
    clock,
    plugins: [payments({ providers: [manualProvider({ expiresAfterMinutes })] })],
  })
  closers.push(kit.close)
  const read = async (paymentId: string) => await kit.billing.payments.get({ paymentId })
  const verify = async (instant: string) => {
    clock.set(instant)
    await kit.billing.$runTask('payments.verify')
  }
  return { ...kit, read, verify }
}

const notchPay = async () => {
  const clock = testClock(NOW)
  const state = { asked: 0, status: 'pending' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const fetch = (url: string, init: RequestInit): Promise<Response> => {
    if ((init.method ?? 'GET') === 'GET') {
      state.asked += 1
      return Promise.resolve(
        answer({ transaction: { amount: 25_000, currency: 'XAF', status: state.status } }),
      )
    }
    return Promise.resolve(
      url.endsWith('/payments')
        ? answer({ transaction: { reference: 'trx.1' } }, 201)
        : answer({ transaction: { status: 'processing' } }, 202),
    )
  }
  const kit = await testBilling({
    clock,
    plugins: [payments({ providers: [notchPayProvider({ fetch, publicKey: 'pk_test_1' })] })],
  })
  closers.push(kit.close)
  const begun = await kit.billing.payments.startAttempt({
    ...due,
    fields: { phone: '+237690000000' },
    method: 'orange_money_cm',
    provider: 'notchpay',
  })
  const read = async () => await kit.billing.payments.get({ paymentId: begun.paymentId })
  const verify = async (instant: string) => {
    clock.set(instant)
    await kit.billing.$runTask('payments.verify')
  }
  return { ...kit, read, state, verify }
}

describe('an attempt nobody confirms', () => {
  it('expires after the delay of its provider, and the payment stays open', async () => {
    const { billing, events, read, verify } = await manual()
    const { paymentId } = await billing.payments.manual.declare({ ...due, reference: 'MP-1' })

    await verify('2026-12-31T09:59:00Z')
    await expect(read(paymentId)).resolves.toMatchObject({ attempts: [{ status: 'processing' }] })

    await verify('2026-12-31T10:01:00Z')
    await expect(read(paymentId)).resolves.toMatchObject({
      attempts: [{ providerStatus: 'declared', status: 'expired' }],
      status: 'initiated',
    })
    expect((await events()).at(-1)?.type).toBe('billing.payment.attempt_expired.v1')

    const again = await billing.payments.manual.declare({ ...due, reference: 'MP-2' })
    expect(again.paymentId).toBe(paymentId)
  })

  it('takes the delay chosen by the application, never under the minimum', async () => {
    const { billing, read, verify } = await manual(60)
    const { paymentId } = await billing.payments.manual.declare({ ...due, reference: 'MP-1' })

    await verify('2026-12-24T11:01:00Z')
    await expect(read(paymentId)).resolves.toMatchObject({ attempts: [{ status: 'expired' }] })
    await expect(manual(59)).rejects.toThrow()
  })
})

describe('a late answer', () => {
  it('keeps the money of a success confirmed after expiry', async () => {
    const { billing, read, verify } = await manual()
    const late = await billing.payments.manual.declare({ ...due, reference: 'MP-1' })
    await verify('2026-12-31T10:01:00Z')

    await billing.payments.manual.confirm({ attemptId: late.attemptId })

    await expect(read(late.paymentId)).resolves.toMatchObject({ status: 'succeeded' })
  })

  it('records a second success as a second payment, never as a lost one', async () => {
    const { billing, read, verify } = await manual()
    const late = await billing.payments.manual.declare({ ...due, reference: 'MP-1' })
    await verify('2026-12-31T10:01:00Z')
    const next = await billing.payments.manual.declare({ ...due, reference: 'MP-2' })
    await billing.payments.manual.confirm({ attemptId: next.attemptId })

    const second = await billing.payments.manual.confirm({ attemptId: late.attemptId })

    expect(second.paymentId).not.toBe(next.paymentId)
    await expect(read(second.paymentId)).resolves.toMatchObject({
      attempts: [{ id: late.attemptId, status: 'succeeded' }],
      status: 'succeeded',
    })
    await expect(read(next.paymentId)).resolves.toMatchObject({ status: 'succeeded' })
  })

  it('does not reopen the payment when an expired attempt is refused', async () => {
    const { billing, read, verify } = await manual()
    const late = await billing.payments.manual.declare({ ...due, reference: 'MP-1' })
    await verify('2026-12-31T10:01:00Z')
    await billing.payments.manual.declare({ ...due, reference: 'MP-2' })

    await billing.payments.manual.reject({ attemptId: late.attemptId, note: 'not found' })

    await expect(read(late.paymentId)).resolves.toMatchObject({ status: 'processing' })
  })

  it('never downgrades a paid payment', async () => {
    const { billing, read, verify } = await manual()
    const late = await billing.payments.manual.declare({ ...due, reference: 'MP-1' })
    await verify('2026-12-31T10:01:00Z')
    const next = await billing.payments.manual.declare({ ...due, reference: 'MP-2' })
    await billing.payments.manual.confirm({ attemptId: late.attemptId })

    await billing.payments.manual.reject({ attemptId: next.attemptId, note: 'not found' })

    await expect(read(late.paymentId)).resolves.toMatchObject({ status: 'succeeded' })
  })
})

describe('a remote provider', () => {
  it('is asked one last time before the attempt expires', async () => {
    const { read, state, verify } = await notchPay()
    state.status = 'complete'

    await verify('2026-12-24T10:31:00Z')

    await expect(read()).resolves.toMatchObject({ status: 'succeeded' })
  })

  it('is still asked for 24 hours after expiry, then no more', async () => {
    const { read, state, verify } = await notchPay()
    await verify('2026-12-24T10:31:00Z')
    await expect(read()).resolves.toMatchObject({
      attempts: [{ status: 'expired' }],
      status: 'initiated',
    })

    await verify('2026-12-25T10:00:00Z')
    const { asked } = state
    await verify('2026-12-25T10:31:00Z')
    expect(state.asked).toBe(asked)

    state.status = 'complete'
    await verify('2026-12-25T10:00:00Z')
    await expect(read()).resolves.toMatchObject({ status: 'succeeded' })
  })
})
