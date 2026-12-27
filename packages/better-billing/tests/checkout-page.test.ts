/** La page de paiement de Billing : servie sans appelant, à côté des fonctions (BB-46). */
import { afterEach, describe, expect, it } from 'vitest'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { openOrder, orderPayable } from './checkout-fixtures.js'
import { testBilling } from './kit/index.js'

const SITE = 'https://clinique.example'
const SCRIPT = /<script type="module" src="(?<src>[^"]+\.js)"><\/script>/u

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const start = async (moved: { basePath?: string; relativePath?: string } = {}) => {
  const kit = await testBilling({
    publicUrl: SITE,
    plugins: [
      payments({ providers: [manualProvider()] }),
      checkoutPortal({ payables: { order: orderPayable }, ...moved }),
    ],
  })
  closers.push(kit.close)
  const session = await openOrder(kit.billing, {
    amountMinor: 30_000,
    currency: 'XAF',
    payer: { id: 'awa', type: 'patient' },
    target: { id: 'o1', type: 'order' },
  })
  return { billing: kit.billing, ...session }
}

describe('the payment page of Billing', () => {
  it.each([
    [{}, '/api/billing/checkout'],
    [{ relativePath: '/pay' }, '/api/billing/pay'],
    [{ basePath: '/counter' }, '/counter'],
  ])('is served without a caller at the address of the link, with %o', async (moved, prefix) => {
    const { billing, token, url } = await start(moved)

    expect(url).toBe(`${SITE}${prefix}/${token}`)
    const response = await billing.$handler(new Request(url), { caller: null })
    const html = await response.text()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    // Le jeton est dans l'adresse : elle ne doit fuir ni par le référent ni par un cache.
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")

    const src = SCRIPT.exec(html)?.groups?.src ?? ''
    const script = await billing.$handler(new Request(`${SITE}${src}`), { caller: null })
    expect(script.headers.get('content-type')).toBe('text/javascript')
    expect(billing.$registry.publicPaths).toContain(src)
  })

  it('finds its session from the token alone, over HTTP', async () => {
    const { billing, sessionId, token } = await start()
    const resolve = async (sent: string, header: string) =>
      await billing.$handler(
        new Request(`${SITE}/api/billing/checkout/resolve`, {
          body: JSON.stringify({ token: sent }),
          headers: { 'content-type': 'application/json', 'x-billing-token': header },
          method: 'POST',
        }),
        { caller: null },
      )

    await expect((await resolve(token, token)).json()).resolves.toStrictEqual({ sessionId })
    expect((await resolve(token, 'wrong')).status).toBe(404)
  })
})
