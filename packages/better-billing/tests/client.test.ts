/** Le SDK client : les mêmes fonctions, à distance, sous les politiques (BB-17). */
import { afterAll, describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'
import { apiOf, generate } from '../src/client/generate.js'
import { BillingClientError, createBillingClient } from '../src/client/index.js'
import { contract, definePlugin } from '../src/core/index.js'
import { openapi } from '../src/plugins/api-reference/openapi.js'
import { testBilling } from './kit/index.js'

const awa = { id: 'awa', type: 'user' }
const anyone = { action: 'shop.read' }
const Order = z.object({ full: z.boolean(), orderId: z.string(), tags: z.array(z.string()) })

const shopApi = contract('shop', 1, { title: 'Boutique' })
const getOrder = shopApi.query('getOrder', {
  input: z.object({
    full: z.boolean().optional(),
    orderId: z.string(),
    tags: z.array(z.string()).optional(),
  }),
  output: Order,
})
const quote = shopApi.command('quote', {
  input: z.object({ amount: z.number() }),
  output: z.object({ state: z.enum(['open', 'paid']), total: z.number() }),
})

const shop = () =>
  definePlugin(shopApi.define([getOrder, quote]), {
    commands: {
      quote: {
        access: anyone,
        handler: (_ctx, { amount }) => ({ state: 'open' as const, total: amount * 2 }),
        http: true,
      },
    },
    queries: {
      getOrder: {
        access: anyone,
        handler: (_ctx, { full = false, orderId, tags = [] }) => ({ full, orderId, tags }),
        http: { path: 'orders/:orderId' },
      },
    },
  })

const SERVER = 'https://shop.test'
const BASE = `${SERVER}/api/billing`
const kit = await testBilling({
  authorize: ({ caller }) => caller.id === 'awa',
  plugins: [shop(), openapi()],
})
afterAll(async () => await kit.close())

/** Le réseau : la requête part droit dans `$handler`. */
const fetchAs =
  (caller: typeof awa | null) =>
  async (url: string, init: RequestInit): Promise<Response> =>
    await kit.billing.$handler(new Request(url, init), { caller })

const published = async () => await (await fetchAs(awa)(`${BASE}/openapi/document`, {})).json()

const connect = async (caller: typeof awa | null = awa) =>
  createBillingClient<typeof kit.billing>({
    api: apiOf(await published()),
    publicUrl: `${SERVER}/`,
    fetch: fetchAs(caller),
  })

describe('the client', () => {
  it('reads with the path and the address, and writes with a body', async () => {
    const client = await connect()

    await expect(
      client.shop.getOrder({ full: true, orderId: 'a b/c', tags: ['x', 'y'] }),
    ).resolves.toStrictEqual({ full: true, orderId: 'a b/c', tags: ['x', 'y'] })
    await expect(client.shop.quote({ amount: 21 })).resolves.toStrictEqual({
      state: 'open',
      total: 42,
    })
  })

  it('has the types of the server functions', async () => {
    const client = await connect()

    expectTypeOf(client.shop.quote).parameter(0).toEqualTypeOf<{ amount: number }>()
    expectTypeOf(client.shop.quote).returns.resolves.toEqualTypeOf<{
      state: 'open' | 'paid'
      total: number
    }>()
  })

  it('turns a refusal into an error with its status and code', async () => {
    const client = await connect(null)

    const refused = client.shop.quote({ amount: 1 })

    await expect(refused).rejects.toBeInstanceOf(BillingClientError)
    await expect(refused).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 })
  })

  it('refuses a function the description does not have', async () => {
    const client = createBillingClient<typeof kit.billing>({ api: {}, publicUrl: BASE })

    await expect(client.shop.quote({ amount: 1 })).rejects.toThrow('shop.quote')
  })
})

describe('a moved plugin', () => {
  it.each([
    [{ relativePath: '/boutique' }, '/api/billing/boutique/quote'],
    [{ basePath: '/ailleurs' }, '/ailleurs/quote'],
  ])('is still called where it is (%o)', async (mount, path) => {
    const moved = await testBilling({
      authorize: () => true,
      plugins: [{ ...shop(), ...mount }, openapi()],
    })
    const send = async (url: string, init: RequestInit): Promise<Response> =>
      await moved.billing.$handler(new Request(url, init), { caller: awa })
    const document = await (await send(`${BASE}/openapi/document`, {})).json()
    const api = apiOf(document)
    const client = createBillingClient<typeof moved.billing>({
      api,
      publicUrl: SERVER,
      fetch: send,
    })

    expect(api['shop.quote']).toStrictEqual({ method: 'POST', path })
    await expect(client.shop.quote({ amount: 2 })).resolves.toStrictEqual({
      state: 'open',
      total: 4,
    })
    await moved.close()
  })
})

describe('an address a provider calls', () => {
  it('is documented but is not a function of the client', () => {
    const post = (operationId: string, more: object = {}) => ({
      post: { operationId, responses: {}, ...more },
    })
    const api = apiOf({
      paths: {
        '/api/billing/shop/quote': post('shop.quote'),
        '/api/billing/webhooks/bank': post('webhooks.receive.bank', { 'x-billing-incoming': true }),
      },
    })

    expect(Object.keys(api)).toStrictEqual(['shop.quote'])
  })
})

describe('the generated file', () => {
  it('holds the address and the types of each function', async () => {
    const source = generate(await published())

    expect(source).toContain(
      '"shop.getOrder": { method: "GET", path: "/api/billing/shop/orders/{orderId}" }',
    )
    expect(source).toContain('export interface Api {')
    expect(source).toContain('quote(input: {')
    expect(source).toContain('"state": "open" | "paid"')
  })
})
