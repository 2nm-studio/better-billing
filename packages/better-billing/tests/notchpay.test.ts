/** Le prestataire Notch Pay, contre un faux réseau (BB-25). */
import { afterEach, describe, expect, it } from 'vitest'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { notchPayProvider } from '../src/plugins/payments/notchpay/index.js'
import { testBilling } from './kit/index.js'

const awa = { id: 'awa', type: 'patient' }
const order = { id: 'order-7', type: 'order' }
const money = { amountMinor: 25_000, currency: 'XAF' }
const asked = {
  ...money,
  fields: { phone: '+237690000000' },
  method: 'orange_money_cm',
  payer: awa,
  provider: 'notchpay',
  target: order,
}

interface Sent {
  readonly body: Record<string, unknown> | undefined
  readonly key: string | null
  readonly method: string
  readonly url: string
}

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const network = (state: { amount?: number; charge?: () => Response; status?: string } = {}) => {
  const sent: Sent[] = []
  const fetch = (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? 'GET'
    sent.push({
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      key: new Headers(init.headers).get('authorization'),
      method,
      url,
    })
    if (method === 'GET') {
      const { amount = 25_000, status = 'complete' } = state
      return Promise.resolve(answer({ transaction: { amount, currency: 'XAF', status } }))
    }
    if (url.endsWith('/payments')) {
      return Promise.resolve(answer({ transaction: { reference: 'trx.1' } }, 201))
    }
    return state.charge
      ? Promise.resolve().then(state.charge)
      : Promise.resolve(answer({ transaction: { status: 'processing' } }, 202))
  }
  return { fetch, sent }
}

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const start = async (state?: Parameters<typeof network>[0]) => {
  const { fetch, sent } = network(state)
  const kit = await testBilling({
    authorize: () => true,
    plugins: [payments({ providers: [notchPayProvider({ fetch, publicKey: 'pk_test_1' })] })],
  })
  closers.push(kit.close)
  const attemptOf = async (paymentId: string) =>
    (await kit.billing.payments.get({ paymentId }))?.attempts[0]
  return { attemptOf, billing: kit.billing, sent }
}

describe('what the payer is offered', () => {
  it('has a button per wallet, within the limits of Notch Pay', async () => {
    const { billing } = await start()
    const methods = async (amountMinor: number, currency = 'XAF') =>
      (await billing.payments.listOptions({ amountMinor, currency })).map(({ method }) => method)

    await expect(methods(25_000)).resolves.toStrictEqual(['orange_money_cm', 'mtn_momo_cm'])
    await expect(methods(50)).resolves.toStrictEqual([])
    await expect(methods(4000, 'EUR')).resolves.toStrictEqual([])
  })
})

describe('starting a payment', () => {
  it('records the attempt, initializes, then charges the wallet', async () => {
    const { attemptOf, billing, sent } = await start()

    const begun = await billing.payments.startAttempt(asked)

    expect(sent.map(({ method, url }) => `${method} ${url}`)).toStrictEqual([
      'POST https://api.notchpay.co/payments',
      'PUT https://api.notchpay.co/payments/trx.1',
    ])
    expect(sent[0]).toMatchObject({
      body: {
        amount: 25_000,
        currency: 'XAF',
        customer: { phone: '+237690000000' },
        reference: begun.attemptId,
      },
      key: 'pk_test_1',
    })
    expect(sent[1]?.body).toStrictEqual({
      channel: 'cm.orange',
      data: { phone: '+237690000000' },
    })
    await expect(attemptOf(begun.paymentId)).resolves.toMatchObject({
      reference: 'trx.1',
      status: 'processing',
    })
  })

  it('fails the attempt when Notch Pay refuses the number, with its message', async () => {
    const { billing } = await start({
      charge: () => answer({ message: 'Invalid phone number' }, 422),
    })

    await expect(billing.payments.startAttempt(asked)).rejects.toMatchObject({
      code: 'PAYMENT_REFUSED',
      message: expect.stringContaining('Invalid phone number'),
    })
    const [payment] = await billing.payments.list({ target: order })
    await expect(billing.payments.get({ paymentId: payment?.id ?? '' })).resolves.toMatchObject({
      attempts: [{ status: 'failed' }],
    })
  })

  it('keeps the attempt open when the charge gets no answer: money may have moved', async () => {
    const { attemptOf, billing } = await start({
      charge: () => {
        throw new TypeError('fetch failed')
      },
    })

    const begun = await billing.payments.startAttempt(asked)

    await expect(attemptOf(begun.paymentId)).resolves.toMatchObject({
      reference: 'trx.1',
      status: 'processing',
    })
  })

  it('asks for the phone number before calling anyone', async () => {
    const { billing, sent } = await start()

    await expect(billing.payments.startAttempt({ ...asked, fields: {} })).rejects.toMatchObject({
      code: 'PHONE_REQUIRED',
    })
    expect(sent).toStrictEqual([])
  })
})

describe('the verification task', () => {
  it.each([
    ['complete', 25_000, 'succeeded'],
    ['failed', 25_000, 'failed'],
    ['pending', 25_000, 'processing'],
    ['complete', 100, 'processing'],
  ])('reads %s of %i and leaves the attempt %s', async (status, amount, expected) => {
    const { attemptOf, billing } = await start({ amount, status })
    const begun = await billing.payments.startAttempt(asked)

    await expect(billing.$runTask('payments.verify')).resolves.toStrictEqual({ outcome: 'done' })

    await expect(attemptOf(begun.paymentId)).resolves.toMatchObject({ status: expected })
  })
})

describe('two accounts side by side', () => {
  it('tells them apart with a badge, each button leading to its own instance', async () => {
    const kit = await testBilling({
      plugins: [
        payments({
          providers: [
            notchPayProvider({ publicKey: 'pk_1' }),
            notchPayProvider({ badge: 'Démo', id: 'notchpayDemo', publicKey: 'pk_2' }),
            manualProvider({ badge: 'Zone CFA', id: 'cfa' }),
          ],
        }),
      ],
    })
    closers.push(kit.close)

    const offered = await kit.billing.payments.listOptions(money)

    expect(offered.map(({ badge, provider }) => [provider, badge])).toStrictEqual([
      ['notchpay', undefined],
      ['notchpay', undefined],
      ['notchpayDemo', 'Démo'],
      ['notchpayDemo', 'Démo'],
      ['cfa', 'Zone CFA'],
    ])
  })
})
