/** Ce qui se paie, et les deux sortes de session (BB-46). */
import { afterEach, describe, expect, it } from 'vitest'
import { createBillingClient } from '../src/client/index.js'
import type { PayableType } from '../src/plugins/checkout-portal/index.js'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { testBilling } from './kit/index.js'

const SITE = 'https://clinique.example'
const awa = { id: 'awa', type: 'patient' }
const bruno = { id: 'bruno', type: 'patient' }
const orders: Record<string, number> = { o1: 30_000 }
const OF_BILLING = /^https:\/\/clinique\.example\/api\/billing\/checkout\/\w{64}$/u
const OF_MINE = /^https:\/\/clinique\.example\/paiement\/\w{64}$/u

const order: PayableType = {
  label: { fr: 'Commande' },
  get: (id) => {
    const total = orders[id]
    return total ? { amountMinor: total, currency: 'XAF', payer: awa } : null
  },
}
const coffee: PayableType = {
  label: { fr: 'Café' },
  get: () => ({ amountMinor: 1000, currency: 'XAF' }),
}

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const start = async (page?: string) => {
  const kit = await testBilling({
    authorize: ({ caller, action, resource }) =>
      action === 'checkout.create' && resource.payer?.id === caller.id,
    publicUrl: SITE,
    plugins: [
      payments({ providers: [manualProvider()] }),
      checkoutPortal({ page, payables: { coffee, order } }),
    ],
  })
  closers.push(kit.close)
  return kit.billing
}
const target = { id: 'o1', type: 'order' } as const

describe('what can be paid', () => {
  it('takes amount, currency and payer from the application', async () => {
    const billing = await start()
    const { sessionId } = await billing.checkout.createHeadlessSession({ target })

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      amountMinor: 30_000,
      currency: 'XAF',
    })
  })

  it('says when the type is not declared or the id is not found', async () => {
    const billing = await start()

    await expect(
      billing.checkout.createHeadlessSession({ target: { id: 'o9', type: 'order' } }),
    ).rejects.toMatchObject({ code: 'TARGET_NOT_FOUND' })
    await expect(
      // @ts-expect-error: a type that is not declared
      billing.checkout.createHeadlessSession({ target: { id: 'o1', type: 'tip' } }),
    ).rejects.toMatchObject({ code: 'PAYABLE_UNKNOWN' })
  })

  it('lets a visitor pay without a payer', async () => {
    const billing = await start()
    const { sessionId } = await billing.checkout.createHeadlessSession({
      target: { id: 'c1', type: 'coffee' },
    })
    await billing.checkout.pay({
      amountMinor: 1000,
      fields: { reference: 'R' },
      method: 'bank_transfer',
      provider: 'manual',
      sessionId,
    })

    const [payment] = await billing.payments.list({ limit: 1 })
    expect(payment?.payer).toStrictEqual({ id: sessionId, type: 'checkout-session' })
  })
})

describe('the two sessions', () => {
  it('gives a hosted link to the page of Billing, or to yours', async () => {
    const billing = await start()
    const hosted = await billing.checkout.createHostedSession({ target })
    const own = await (await start('/paiement')).checkout.createHostedSession({ target })

    expect(hosted.url).toMatch(OF_BILLING)
    expect(own.url).toMatch(OF_MINE)
  })

  it('asks authorize when the caller creates one, and refuses instalments to it', async () => {
    const billing = await start()

    await expect(
      billing.$as(awa).checkout.createHeadlessSession({ target }),
    ).resolves.toHaveProperty('token')
    await expect(
      billing.$as(bruno).checkout.createHeadlessSession({ target }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(
      billing.$as(awa).checkout.createHeadlessSession({ partial: { mode: 'free' }, target }),
    ).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })

  it('checks the person when a server route creates a hosted link with $as', async () => {
    const billing = await start()
    const create = async (caller: typeof awa | null) =>
      await billing.$as(caller).checkout.createHostedSession({ target })

    await expect(create(awa)).resolves.toHaveProperty('url')
    await expect(create(bruno)).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
    await expect(create(null)).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
  })

  it('pays from the browser with the token, through the client SDK', async () => {
    const billing = await start()
    const client = createBillingClient<typeof billing>({
      api: {
        'checkout.createHeadlessSession': {
          method: 'POST',
          path: '/api/billing/checkout/create-headless-session',
        },
        'checkout.get': { method: 'GET', path: '/api/billing/checkout/get' },
      },
      fetch: async (url, init) =>
        await billing.$handler(new Request(url, init), {
          caller: url.includes('create') ? awa : null,
        }),
      publicUrl: SITE,
    })

    const { sessionId, token } = await client.checkout.createHeadlessSession({ target })

    await expect(client.checkout.get({ sessionId }, { token })).resolves.toMatchObject({
      amountMinor: 30_000,
    })
    await expect(client.checkout.get({ sessionId })).rejects.toMatchObject({ status: 401 })
  })
})
