/** Les quatre écrans webhooks du portail (BB-63). */
import { branding } from '@2nm-studio/better-billing/branding'
import { directory } from '@2nm-studio/better-billing/directory'
import { events as paymentEvents, payments } from '@2nm-studio/better-billing/payments'
import { manualProvider } from '@2nm-studio/better-billing/payments/manual'
import { webhooks } from '@2nm-studio/better-billing/webhooks'
import { defineWebhook } from '@2nm-studio/better-billing/webhooks/contract'
import { afterEach, describe, expect, it } from 'vitest'
import { testBilling } from '../../better-billing/tests/kit/index.js'
import { adminPortal } from '../src/index.js'

const SITE = 'https://clinic.example'
const staff = { id: 'sam', type: 'user' }
const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const bank = defineWebhook({
  handle: () => undefined,
  id: 'bank',
  parse: () => ({ data: {}, id: 'x' }),
  path: 'bank/paid',
  verify: () => true,
})

interface Seen {
  readonly host: { readonly eventTypes: { type: string }[]; readonly hidden: string[] }
  readonly rows: {
    readonly adresses: object[]
    readonly destinations: { _: { id: string } }[]
    readonly envois: object[]
  }
}

const portal = async ({ sends }: { sends: boolean }) => {
  const kit = await testBilling({
    authorize: () => true,
    publicUrl: SITE,
    plugins: [
      branding({ brand: { name: 'Akwa' } }),
      directory({}),
      payments({ providers: [manualProvider()] }),
      webhooks({
        fetch: () => Promise.resolve(new Response(null, { status: 204 })),
        receives: [bank],
        ...(sends && { secret: () => 'destination-signing-test', sends: paymentEvents }),
      }),
      adminPortal(),
    ],
  })
  closers.push(kit.close)
  const url = `${SITE}/api/billing/admin`
  const ask = async (request: Request) => await kit.billing.$handler(request, { caller: staff })
  return {
    billing: kit.billing,
    open: async (): Promise<Seen> => {
      const found = await ask(new Request(url, { headers: { 'x-admin-data': 'snapshot' } }))
      return await found.json()
    },
    post: async (action: string, values: object, row: object = {}) =>
      await ask(
        new Request(url, {
          body: JSON.stringify({ action, key: crypto.randomUUID(), row, values }),
          headers: { 'content-type': 'application/json', origin: SITE },
          method: 'POST',
        }),
      ),
  }
}

const HOOK = 'https://hooks.example/billing'

describe('the admin portal, webhooks', () => {
  it('shows the addresses to give to providers', async () => {
    const { open } = await portal({ sends: false })

    const { host, rows } = await open()

    expect(rows.adresses).toStrictEqual([
      { Adresse: `${SITE}/api/billing/webhooks/bank/paid`, Prestataire: 'Webhook bank' },
    ])
    expect(host.hidden).toStrictEqual(expect.arrayContaining(['destinations', 'envois']))
  })

  it('adds, changes, stops and removes a destination', async () => {
    const { open, post } = await portal({ sends: true })
    const { host } = await open()
    const events = host.eventTypes.map(({ type }) => type)
    expect(events.length).toBeGreaterThan(0)

    const added = await post('createDestination', { Adresse: HOOK, Événements: events })
    expect(added.status).toBe(200)
    const [first] = (await open()).rows.destinations
    expect(first).toMatchObject({ Adresse: HOOK, État: 'Active' })
    const row = { id: first?._.id }

    await post('disableDestination', {}, row)
    expect((await open()).rows.destinations[0]).toMatchObject({ État: 'Désactivée' })
    await post('enableDestination', {}, row)
    await post('updateDestination', { Adresse: `${HOOK}-2`, Événements: events.slice(0, 1) }, row)
    expect((await open()).rows.destinations[0]).toMatchObject({
      Adresse: `${HOOK}-2`,
      État: 'Active',
    })
    await post('removeDestination', {}, row)
    expect((await open()).rows.destinations).toStrictEqual([])
  })

  it('refuses an address that is not https', async () => {
    const { open, post } = await portal({ sends: true })
    const { host } = await open()

    const answer = await post('createDestination', {
      Adresse: 'http://hooks.example',
      Événements: [host.eventTypes[0]?.type],
    })

    expect(answer.ok).toBe(false)
    expect((await open()).rows.destinations).toStrictEqual([])
  })

  it('shows what was sent, and where', async () => {
    const { billing, open, post } = await portal({ sends: true })
    const { host } = await open()
    await post('createDestination', {
      Adresse: HOOK,
      Événements: host.eventTypes.map(({ type }) => type),
    })
    await billing.payments.manual.record({
      amountMinor: 500,
      currency: 'XAF',
      payer: { id: 'awa', type: 'patient' },
      target: { id: 'order-1', type: 'order' },
    })
    await billing.$processEvents()

    const { rows } = await open()

    expect(rows.envois[0]).toMatchObject({ Destination: HOOK, État: 'Envoyé', Essais: 1 })
  })
})
