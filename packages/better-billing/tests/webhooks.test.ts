/** Recevoir les appels des services, envoyer les événements (BB-40). */
import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notchPayProvider, notchPayWebhook } from '../../notchpay/src/index.js'
import { events as paymentEvents, payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { defineWebhook } from '../src/plugins/webhooks/contract/index.js'
import { webhooks } from '../src/plugins/webhooks/index.js'
import { testBilling, testClock } from './kit/index.js'

const HASH = 'hash-test'
const SECRET = ['destination', 'signing', 'test'].join('-')
const ADDRESS = 'https://app.example/api/billing/webhooks/payments/notchpay'
const asked = {
  amountMinor: 25_000,
  currency: 'XAF',
  fields: { phone: '+237690000000' },
  method: 'orange_money_cm',
  payer: { id: 'awa', type: 'patient' },
  provider: 'notchpay',
  target: { id: 'order-7', type: 'order' },
}
const SIGNATURE = /^t=(?<at>\d+),v1=(?<mac>[0-9a-f]+)$/u
const staff = { id: 'sam', type: 'staff' }

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

interface Sent {
  readonly body: string
  readonly headers: Record<string, string>
  readonly url: string
}

const start = async () => {
  const state = new Map([
    ['provider', 'up'],
    ['destination', 'up'],
  ])
  const sent: Sent[] = []
  const notch = (url: string, init: RequestInit): Promise<Response> => {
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
  const send = (url: string, init: RequestInit): Promise<Response> => {
    sent.push({ body: String(init.body), headers: init.headers as Record<string, string>, url })
    return Promise.resolve(
      new Response(null, { status: state.get('destination') === 'up' ? 204 : 500 }),
    )
  }
  const clock = testClock('2026-12-26T10:00:00.000Z')
  const kit = await testBilling({
    clock,
    authorize: () => true,
    plugins: [
      payments({
        providers: [
          manualProvider(),
          notchPayProvider({ fetch: notch, publicKey: 'pk_test_1', webhookHashKey: HASH }),
        ],
      }),
      webhooks({
        fetch: send,
        receives: [notchPayWebhook()],
        secret: () => SECRET,
        sends: paymentEvents,
      }),
    ],
  })
  closers.push(kit.close)
  const { billing } = kit
  const call = async (body: string, signature?: string, url = ADDRESS) =>
    await billing.$handler(
      new Request(url, {
        body,
        headers: {
          origin: 'https://api.notchpay.co',
          'x-notch-signature': signature ?? createHmac('sha256', HASH).update(body).digest('hex'),
        },
        method: 'POST',
      }),
      { caller: null },
    )
  const begin = async () => {
    const begun = await billing.payments.startAttempt(asked)
    return async () =>
      (await billing.payments.get({ paymentId: begun.paymentId }))?.attempts[0]?.status
  }
  const calls = async () => (await billing.webhooks.listCalls({})).map(({ status }) => status)
  return { begin, billing, call, calls, clock, sent, state }
}

const event = JSON.stringify({ data: { reference: 'trx.1' }, id: 'evt_1' })

describe('receiving', () => {
  it('accepts Notch Pay without a caller, and asks the state again', async () => {
    const { begin, call, calls } = await start()
    const attempt = await begin()

    await expect(call(event)).resolves.toHaveProperty('status', 200)

    await expect(attempt()).resolves.toBe('succeeded')
    await expect(calls()).resolves.toStrictEqual(['processed'])
  })

  it('keeps and refuses a wrong signature', async () => {
    const { begin, call, calls } = await start()
    const attempt = await begin()

    await expect(call(event, 'a'.repeat(64))).resolves.toHaveProperty('status', 401)

    await expect(attempt()).resolves.toBe('processing')
    await expect(calls()).resolves.toStrictEqual(['rejected'])
  })

  it('keeps and refuses an unknown address', async () => {
    const { call, calls } = await start()

    await expect(call(event, undefined, `${ADDRESS}x`)).resolves.toHaveProperty('status', 404)

    await expect(calls()).resolves.toStrictEqual(['rejected'])
  })

  it('handles the same event once', async () => {
    const { begin, call, calls } = await start()
    await begin()

    await call(event)
    await expect(call(event)).resolves.toHaveProperty('status', 200)

    expect([...(await calls())].sort((a, b) => a.localeCompare(b))).toStrictEqual([
      'duplicate',
      'processed',
    ])
  })

  it('takes a failed call up again', async () => {
    const { begin, billing, call, calls, clock, state } = await start()
    const attempt = await begin()
    state.set('provider', 'down')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    await expect(call(event)).resolves.toHaveProperty('status', 200)
    await expect(calls()).resolves.toStrictEqual(['failed'])

    state.set('provider', 'up')
    clock.set('2026-12-26T10:05:00.000Z')
    await billing.$runTask('webhooks.retry')

    await expect(attempt()).resolves.toBe('succeeded')
    await expect(calls()).resolves.toStrictEqual(['processed'])
    logged.mockRestore()
  })

  it('sends back what the definition answers, again for a duplicate', async () => {
    const bank = defineWebhook({
      handle: (_ctx, { data }) => ({
        body: { echo: data },
        status: 'processed',
        statusCode: 201,
      }),
      id: 'bank',
      parse: ({ body }) => ({ data: body, id: 'one' }),
      path: 'bank-notify',
      title: 'Banque',
      verify: (_ctx, { url }) => url.endsWith('?key=good'),
    })
    const kit = await testBilling({ plugins: [webhooks({ receives: [bank] })] })
    closers.push(kit.close)
    const post = async (query: string) =>
      await kit.billing.$handler(
        new Request(`https://app.example/api/billing/webhooks/bank-notify${query}`, {
          body: 'hello',
          method: 'POST',
        }),
        { caller: null },
      )

    expect((await post('?key=bad')).status).toBe(401)
    const answers = [await post('?key=good'), await post('?key=good')]

    expect(answers.map(({ status }) => status)).toStrictEqual([201, 201])
    await expect(Promise.all(answers.map(async (one) => await one.json()))).resolves.toStrictEqual([
      { echo: 'hello' },
      { echo: 'hello' },
    ])
  })

  it('publishes its addresses', async () => {
    const { billing } = await start()

    expect(billing.$registry.addresses).toStrictEqual([
      {
        path: '/api/billing/webhooks/payments/notchpay',
        plugin: 'webhooks',
        title: 'Webhook notchpay',
      },
    ])
    await expect(billing.webhooks.listAddresses({})).resolves.toStrictEqual([
      {
        id: 'notchpay',
        path: '/api/billing/webhooks/payments/notchpay',
        title: 'Webhook notchpay',
        url: null,
      },
    ])
  })
})

describe('sending', () => {
  const chosen = 'billing.payment.succeeded'
  const url = 'https://validation.example/hooks'

  it('lists what may be sent', async () => {
    const { billing } = await start()

    const types = await billing.webhooks.listEventTypes({})

    expect(types.map(({ type }) => type)).toContain(chosen)
  })

  it('sends a chosen event, signed, and nothing else', async () => {
    const { begin, billing, call, sent } = await start()
    await billing.webhooks.createDestination({ events: [chosen], url })
    await begin()

    await call(event)

    expect(sent).toHaveLength(1)
    const [{ body, headers }] = sent as [Sent]
    expect(JSON.parse(body)).toMatchObject({ type: `${chosen}.v1` })
    const { at, mac } = SIGNATURE.exec(headers['x-billing-signature'] as string)?.groups ?? {}
    expect(mac).toBe(createHmac('sha256', SECRET).update(`${at}.${body}`).digest('hex'))
    await expect(billing.webhooks.listDispatches({})).resolves.toMatchObject([
      { status: 'sent', tries: 1 },
    ])
  })

  it('tries again later when the destination is down', async () => {
    const { begin, billing, call, clock, sent, state } = await start()
    await billing.webhooks.createDestination({ events: [chosen], url })
    await begin()
    state.set('destination', 'down')

    await call(event)
    await billing.$runTask('webhooks.retry')
    expect(sent).toHaveLength(1)

    state.set('destination', 'up')
    clock.set('2026-12-26T10:02:00.000Z')
    await billing.$runTask('webhooks.retry')

    expect(sent).toHaveLength(2)
    await expect(billing.webhooks.listDispatches({})).resolves.toMatchObject([
      { status: 'sent', tries: 2 },
    ])
  })

  it('lets a staff member manage destinations', async () => {
    const { billing } = await start()
    const admin = billing.$as(staff)

    const made = await admin.webhooks.createDestination({ events: [chosen], url })
    await admin.webhooks.updateDestination({ active: false, destinationId: made.id })

    await expect(admin.webhooks.listDestinations({})).resolves.toStrictEqual([
      { active: false, events: [chosen], id: made.id, url },
    ])
    await admin.webhooks.removeDestination({ destinationId: made.id })
    await expect(admin.webhooks.listDestinations({})).resolves.toStrictEqual([])
  })

  it.each([
    'http://validation.example/hooks',
    'https://localhost/hooks',
    'https://10.0.0.4/hooks',
    'https://192.168.1.2/hooks',
    'https://[::1]/hooks',
  ])('refuses the address %s', async (refused) => {
    const { billing } = await start()

    await expect(
      billing.webhooks.createDestination({ events: [chosen], url: refused }),
    ).rejects.toMatchObject({ code: 'WEBHOOK_URL_REFUSED' })
  })

  it('refuses an event the application does not send', async () => {
    const { billing } = await start()

    await expect(
      billing.webhooks.createDestination({ events: ['billing.other'], url }),
    ).rejects.toMatchObject({ code: 'WEBHOOK_EVENT_UNKNOWN' })
  })
})
