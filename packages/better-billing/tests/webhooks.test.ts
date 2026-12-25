/** Les appels entrants des prestataires : reçus, enregistrés, puis vérifiés (BB-27). */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { payments } from '../src/plugins/payments/index.js'
import { notchPayProvider } from '../src/plugins/payments/notchpay/index.js'
import { testBilling } from './kit/index.js'

const SECRET = 'hash_test_1'
const ADDRESS = 'https://clinique.example/api/billing/webhooks/payments/notchpay'
const asked = {
  amountMinor: 25_000,
  currency: 'XAF',
  fields: { phone: '+237690000000' },
  method: 'orange_money_cm',
  payer: { id: 'awa', type: 'patient' },
  provider: 'notchpay',
  target: { id: 'order-7', type: 'order' },
}

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const start = async () => {
  const state = new Map([['provider', 'up']])
  const fetch = (url: string, init: RequestInit): Promise<Response> => {
    if (init.method === 'GET') {
      return Promise.resolve(
        state.get('provider') === 'down'
          ? answer({}, 503)
          : answer({ transaction: { amount: 25_000, currency: 'XAF', status: 'complete' } }),
      )
    }
    return Promise.resolve(
      url.endsWith('/payments')
        ? answer({ transaction: { reference: 'trx.1' } }, 201)
        : answer({ transaction: { status: 'processing' } }, 202),
    )
  }
  const kit = await testBilling({
    authorize: () => true,
    plugins: [
      payments({
        providers: [notchPayProvider({ fetch, publicKey: 'pk_test_1', webhookHashKey: SECRET })],
      }),
    ],
  })
  closers.push(kit.close)
  const { billing } = kit
  const begun = await billing.payments.startAttempt(asked)
  const attempt = async () =>
    (await billing.payments.get({ paymentId: begun.paymentId }))?.attempts[0]?.status
  const call = async (body: string, signature?: string, url = ADDRESS) =>
    await billing.$handler(
      new Request(url, {
        body,
        headers: {
          origin: 'https://api.notchpay.co',
          'x-notch-signature': signature ?? createHmac('sha256', SECRET).update(body).digest('hex'),
        },
        method: 'POST',
      }),
      { caller: null },
    )
  const received = async () => (await billing.payments.listWebhooks({})).map(({ status }) => status)
  return { attempt, billing, call, received, state }
}

const event = JSON.stringify({ data: { reference: 'trx.1' }, id: 'evt_1' })

describe('a webhook from Notch Pay', () => {
  it('is accepted without a caller, and the state is asked again', async () => {
    const { attempt, call, received } = await start()

    await expect(call(event)).resolves.toHaveProperty('status', 200)

    await expect(attempt()).resolves.toBe('succeeded')
    await expect(received()).resolves.toStrictEqual(['processed'])
  })

  it('is kept and refused when the signature is wrong', async () => {
    const { attempt, call, received } = await start()

    await expect(call(event, 'a'.repeat(64))).resolves.toHaveProperty('status', 401)

    await expect(attempt()).resolves.toBe('processing')
    await expect(received()).resolves.toStrictEqual(['rejected'])
  })

  it('is kept and refused for a provider that does not exist', async () => {
    const { call, received } = await start()

    await expect(call(event, undefined, `${ADDRESS}x`)).resolves.toHaveProperty('status', 404)

    await expect(received()).resolves.toStrictEqual(['rejected'])
  })

  it('is marked duplicate the second time', async () => {
    const { call, received } = await start()

    await call(event)
    await expect(call(event)).resolves.toHaveProperty('status', 200)

    await expect(received()).resolves.toStrictEqual(['duplicate', 'processed'])
  })

  it('is taken up again by the task when the provider was unreachable', async () => {
    const { attempt, billing, call, received, state } = await start()
    state.set('provider', 'down')

    await expect(call(event)).resolves.toHaveProperty('status', 200)
    await expect(received()).resolves.toStrictEqual(['failed'])

    state.set('provider', 'up')
    await expect(billing.$runTask('payments.verify')).resolves.toStrictEqual({ outcome: 'done' })

    await expect(attempt()).resolves.toBe('succeeded')
    await expect(received()).resolves.toStrictEqual(['processed'])
  })

  it('refuses more than one megabyte', async () => {
    const { call, received } = await start()

    await expect(call('a'.repeat(1_048_577))).resolves.toHaveProperty('status', 413)

    await expect(received()).resolves.toStrictEqual([])
  })
})

describe('two Notch Pay accounts', () => {
  it('have an address and a signing key each', async () => {
    const account = <const Id extends string>(id: Id) =>
      notchPayProvider({ id, publicKey: `pk_${id}`, webhookHashKey: `hash_${id}` })
    const kit = await testBilling({
      plugins: [payments({ providers: [account('notchpay'), account('notchpayDemo')] })],
    })
    closers.push(kit.close)
    const send = async (id: string, key: string) =>
      await kit.billing.$handler(
        new Request(ADDRESS.replace('payments/notchpay', `payments/${id}`), {
          body: event,
          headers: { 'x-notch-signature': createHmac('sha256', key).update(event).digest('hex') },
          method: 'POST',
        }),
        { caller: null },
      )

    await expect(send('notchpayDemo', 'hash_notchpay')).resolves.toHaveProperty('status', 401)
    await expect(send('notchpayDemo', 'hash_notchpayDemo')).resolves.toHaveProperty('status', 200)
    await expect(kit.billing.payments.listWebhooks({})).resolves.toMatchObject([
      { provider: 'notchpayDemo' },
      { provider: 'notchpayDemo' },
    ])
  })
})
