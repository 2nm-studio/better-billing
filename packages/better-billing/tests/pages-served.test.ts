/** A page served on request: it knows who calls, and calls functions as that caller (BB-29). */
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { ServedRequest } from '../src/core/index.js'
import { contract, createBilling, definePlugin } from '../src/core/index.js'

const SITE = 'https://shop.test'
const awa = { id: 'awa', type: 'user' }
const zoe = { id: 'zoe', type: 'user' }
const api = contract('shop', 1)
const get = api.query('getOrder', { input: z.object({ orderId: z.string() }), output: z.string() })
const cancel = api.command('cancel', { input: z.object({ orderId: z.string() }), output: z.null() })

const app = async ({ address, billing, request, rest }: ServedRequest) => {
  const posted = request.method === 'POST' ? String((await request.formData()).get('note')) : ''
  const order = await billing.call('shop.getOrder', { orderId: 'o1' })
  const [may] = await billing.can([{ action: 'shop.cancel' }])
  return new Response([address, rest, order, may, posted].join('|'), {
    headers: { 'content-type': 'text/html' },
  })
}

const shop = (relativePath?: string) =>
  definePlugin(api.define([get, cancel]), {
    relativePath,
    queries: { getOrder: { access: { action: 'shop.read' }, handler: () => 'order one' } },
    commands: { cancel: { access: { action: 'shop.cancel' }, handler: () => null } },
    pages: { app: { action: 'shop.open', path: '*', serve: app } },
  })

const start = (options: { basePath?: string; relativePath?: string } = {}) =>
  createBilling({
    authorize: ({ action, caller }) => caller.id === 'awa' && action !== 'shop.cancel',
    basePath: options.basePath,
    plugins: [shop(options.relativePath)],
    trustedOrigins: ['https://back-office.test'],
  })

const form = (path: string, origin?: string) =>
  new Request(`${SITE}${path}`, {
    body: new URLSearchParams({ note: 'late' }),
    headers: origin ? { origin } : {},
    method: 'POST',
  })

describe('a page served on request', () => {
  it.each([
    [{}, '/api/billing/shop'],
    [{ relativePath: '/back' }, '/api/billing/back'],
    [{ basePath: '/counter' }, '/counter/shop'],
  ])('knows its own address and calls as the caller, with %o', async (options, address) => {
    const billing = start(options)

    const response = await billing.$handler(new Request(`${SITE}${address}/orders/o1`), {
      caller: awa,
    })

    await expect(response.text()).resolves.toBe(`${address}|orders/o1|order one|no|`)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('refuses nobody and whoever the policy does not let in', async () => {
    const billing = start()
    const ask = async (caller: typeof awa | null) =>
      await billing.$handler(new Request(`${SITE}/api/billing/shop`), { caller })

    expect((await ask(null)).status).toBe(401)
    expect((await ask(zoe)).status).toBe(404)
  })

  it('takes a form only from an origin it trusts', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const billing = start()
    const send = async (origin?: string) =>
      await billing.$handler(form('/api/billing/shop/orders', origin), { caller: awa })

    await expect((await send(SITE)).text()).resolves.toContain('|late')
    expect((await send('https://back-office.test')).status).toBe(200)
    expect((await send('https://evil.test')).status).toBe(403)
    expect((await send()).status).toBe(403)
    vi.restoreAllMocks()
  })
})

describe('a page that is refused', () => {
  const guarded = definePlugin(api.define([get, cancel]), {
    queries: { getOrder: { access: { action: 'shop.read' }, handler: () => 'order one' } },
    commands: { cancel: { access: { action: 'shop.cancel' }, handler: () => null } },
    pages: {
      app: {
        action: 'shop.open',
        path: '*',
        refused: (ctx, { rest, status }) => ({
          body: `refused|${status}|${rest}|${ctx.mount.path}`,
          contentType: 'text/html',
        }),
        serve: app,
      },
    },
  })
  const billing = createBilling({
    authorize: ({ caller }) => caller.id === 'awa',
    plugins: [guarded],
  })
  const ask = (caller: typeof awa | null, accept: string, method = 'GET') =>
    billing.$handler(
      new Request(`${SITE}/api/billing/shop/orders`, {
        headers: { accept, origin: SITE },
        method,
      }),
      { caller },
    )

  it.each([
    [zoe, 404],
    [null, 401],
  ])('shows the page of the plugin to a browser (%o)', async (caller, status) => {
    const response = await ask(caller, 'text/html,*/*')

    expect(response.status).toBe(status)
    expect(response.headers.get('cache-control')).toBe('no-store')
    await expect(response.text()).resolves.toBe(`refused|${status}|orders|/api/billing/shop`)
  })

  it.each([
    ['application/json', 'GET'],
    ['text/html', 'POST'],
  ])('keeps the JSON answer for %s %s', async (accept, method) => {
    const response = await ask(zoe, accept, method)

    expect(response.headers.get('content-type')).toBe('application/json')
  })
})
