/** Adresses propres à un plugin, pages à chemin libre et `can` (BB-30). */
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { contract, createBilling, definePlugin } from '../src/core/index.js'
import { catalog } from '../src/plugins/catalog/index.js'

const awa = { id: 'awa', type: 'user' }
const api = contract('shop', 1)
const get = api.query('getOrder', { input: z.object({ orderId: z.string() }), output: z.unknown() })
const cancel = api.command('cancel', {
  input: z.object({ orderId: z.string() }),
  output: z.unknown(),
})

const shop = ({ basePath, pagesPath }: { basePath?: string; pagesPath?: string } = {}) =>
  definePlugin(api.define([get, cancel]), {
    basePath,
    pagesPath,
    queries: {
      getOrder: {
        access: {
          action: 'shop.read',
          resource: (_ctx, { orderId }) => (orderId === 'o1' ? { owner: 'awa' } : null),
        },
        handler: (_ctx, { orderId }) => orderId,
        http: { path: 'orders/:orderId' },
      },
    },
    commands: {
      cancel: { access: { action: 'shop.cancel' }, handler: () => null, http: true },
    },
    pages: {
      app: {
        action: 'shop.open',
        path: '*',
        respond: ({ rest }) =>
          rest === 'logo.png'
            ? { body: new Uint8Array([1, 2]), cache: 'immutable', contentType: 'image/png' }
            : { body: `page:${rest}`, contentType: 'text/html' },
      },
    },
  })

const policies = {
  'shop.cancel': () => false,
  'shop.open': () => true,
  'shop.read': async ({ caller, resource }: Parameters<import('../src/core/index.js').Policy>[0]) =>
    (await resource<{ owner: string }>()).owner === caller.id,
}

const call = (billing: { $handler: ReturnType<typeof createBilling>['$handler'] }, path: string) =>
  billing.$handler(new Request(`https://shop.test${path}`), { caller: awa })

describe('a plugin mounted elsewhere', () => {
  const billing = createBilling({
    plugins: [shop({ basePath: '/boutique/', pagesPath: '/billing/admin' })],
    policies,
  })

  it('answers at its own address only', async () => {
    expect(await (await call(billing, '/boutique/orders/o1')).json()).toBe('o1')
    expect((await call(billing, '/api/billing/shop/orders/o1')).status).toBe(404)
  })

  it('publishes its addresses and the prefixes to forward', () => {
    expect(billing.$registry.routes.map(({ path }) => path).sort()).toEqual([
      '/boutique/cancel',
      '/boutique/orders/{orderId}',
    ])
    expect(billing.$registry.mounts).toEqual(['/api/billing', '/billing/admin', '/boutique'])
  })

  it('serves every address under a free page, bytes included', async () => {
    const paths = ['', '/', '/invoices/inv_1'].map((rest) => `/billing/admin${rest}`)
    const bodies = await Promise.all(
      paths.map(async (path) => await (await call(billing, path)).text()),
    )
    expect(bodies).toEqual(['page:', 'page:', 'page:invoices/inv_1'])
    const logo = await call(billing, '/billing/admin/logo.png')
    expect([...new Uint8Array(await logo.arrayBuffer())]).toEqual([1, 2])
    expect(logo.headers.get('cache-control')).toBe('private, max-age=31536000, immutable')
  })

  it('refuses the same address twice', () => {
    const other = contract('other', 1)
    const same = definePlugin(
      other.define([other.command('cancel', { input: z.object({}), output: z.unknown() })]),
      {
        basePath: '/boutique',
        commands: {
          cancel: { access: { action: 'other.cancel' }, handler: () => null, http: true },
        },
      },
    )
    expect(() => createBilling({ plugins: [shop({ basePath: '/boutique' }), same] })).toThrow(
      expect.objectContaining({ code: 'HTTP_ADDRESS_CONFLICT' }),
    )
  })

  it('leaves the default addresses untouched', () => {
    const plain = createBilling({ plugins: [shop()], policies })
    expect(plain.$registry.mounts).toEqual(['/api/billing'])
    expect(plain.$registry.routes[0]?.path).toContain('/api/billing/shop/')
  })

  it('is offered by the plugins of the library', () => {
    expect(catalog({ basePath: '/produits' }).basePath).toBe('/produits')
  })
})

describe('asking what one may do', () => {
  const billing = createBilling({ plugins: [shop()], policies })

  it('answers yes, no or depends, without logging a refusal', async () => {
    const warn = vi.spyOn(console, 'warn')
    const answers = await billing
      .$as(awa)
      .can([
        { action: 'shop.open' },
        { action: 'shop.cancel' },
        { action: 'shop.read' },
        { action: 'shop.read', input: { orderId: 'o1' } },
        { action: 'shop.read', input: { orderId: 'o2' } },
        { action: 'shop.unknown' },
      ])
    expect(answers).toEqual(['yes', 'no', 'depends', 'yes', 'no', 'no'])
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('says no to a stranger', async () => {
    expect(await billing.$as(null).can([{ action: 'shop.open' }])).toEqual(['no'])
  })
})
