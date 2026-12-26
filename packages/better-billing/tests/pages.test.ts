/** Les routes visibles dans le registre, et les pages qu'un plugin sert (BB-15). */
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { contract, createBilling, definePlugin } from '../src/core/index.js'

const awa = { id: 'awa', type: 'user' }
const shopApi = contract('shop', 1)
const get = shopApi.query('getOrder', {
  input: z.object({ orderId: z.string() }),
  output: z.unknown(),
})
const hidden = shopApi.query('hidden', { input: z.object({}), output: z.unknown() })
const anyone = { action: 'shop.read' }

const shop = () =>
  definePlugin(shopApi.define([get, hidden]), {
    queries: {
      getOrder: { access: anyone, handler: () => ({}), http: { path: 'orders/:orderId' } },
      hidden: { handler: () => ({}) },
    },
  })

const atlas = () =>
  definePlugin(contract('atlas', 1).define([]), {
    pages: {
      index: {
        action: 'atlas.read',
        path: '',
        respond: ({ registry }) => ({
          body: registry.routes.map(({ method, path }) => `${method} ${path}`).join(),
          contentType: 'text/plain',
        }),
      },
      map: {
        action: 'atlas.read',
        respond: ({ basePath }) => ({ body: basePath, contentType: 'text/plain' }),
      },
    },
  })

interface Server {
  readonly $handler: (
    request: Request,
    options: { readonly caller: typeof awa },
  ) => Promise<Response>
}

const ask = async (billing: Server, path: string, caller = awa) =>
  await billing.$handler(new Request(`https://shop.test${path}`), { caller })

describe('routes and pages', () => {
  it('lists the opened functions only, as the handler serves them', () => {
    const { $registry } = createBilling({ authorize: () => true, plugins: [shop()] })

    expect($registry.routes).toMatchObject([
      {
        kind: 'query',
        method: 'GET',
        operation: 'shop.getOrder',
        path: '/api/billing/shop/orders/{orderId}',
        plugin: 'shop',
      },
    ])
    expect($registry.routes).toHaveLength(1)
  })

  it('serves a page from the registry, under the base path', async () => {
    const billing = createBilling({
      authorize: () => true,
      basePath: '/pay',
      plugins: [shop(), atlas()],
    })

    const index = await ask(billing, '/pay/atlas')
    expect(index.headers.get('content-type')).toBe('text/plain')
    await expect(index.text()).resolves.toBe('GET /pay/shop/orders/{orderId}')
    await expect((await ask(billing, '/pay/atlas/map')).text()).resolves.toBe('/pay')
  })

  it('asks the policy first, and refuses everything without it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const authorize = vi.fn(() => false)
    const refused = createBilling({ authorize, plugins: [atlas()] })
    const closed = createBilling({ plugins: [atlas()] })

    expect((await ask(refused, '/api/billing/atlas')).status).toBe(404)
    expect(authorize).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'atlas.read', caller: awa }),
    )
    expect((await ask(closed, '/api/billing/atlas')).status).toBe(404)
    vi.restoreAllMocks()
  })
})
