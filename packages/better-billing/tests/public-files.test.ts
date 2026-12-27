/** Les fichiers publics : déclarés par `staticFile`, servis par le cœur (BB-46). */
import { afterEach, describe, expect, it } from 'vitest'
import { staticFile } from '../src/core/index.js'
import { branding } from '../src/plugins/branding/index.js'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { bankTransfer, manualProvider } from '../src/plugins/payments/manual/index.js'
import { openOrder, orderPayable } from './checkout-fixtures.js'
import { testBilling } from './kit/index.js'

const PNG = btoa('a logo')
const SVG = btoa('<svg xmlns="http://www.w3.org/2000/svg"/>')
const SITE = 'https://clinique.example'
const logo = staticFile('logo.svg', SVG)
const bank = staticFile('uba.png', PNG)
const ADDRESS = /^https:\/\/clinique\.example\/api\/finance\/public\/logo\.[0-9a-f]{8}\.svg$/u

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const start = async (basePath = '/api/finance') => {
  const kit = await testBilling({
    basePath,
    publicUrl: SITE,
    plugins: [
      branding({ brand: { logo, name: 'Clinique Akwa' } }),
      payments({
        providers: [
          manualProvider({
            methods: [
              bankTransfer({
                holder: 'Clinique Akwa',
                account: '10001',
                bank: 'UBA',
                country: 'CM',
                currencies: ['XAF'],
                logo: bank,
              }),
            ],
          }),
        ],
      }),
      checkoutPortal({ page: '/payer', payables: { order: orderPayable } }),
    ],
  })
  closers.push(kit.close)
  return kit.billing
}

const view = async (billing: Awaited<ReturnType<typeof start>>) => {
  const { sessionId } = await openOrder(billing, {
    amountMinor: 1000,
    currency: 'XAF',
    payer: { id: 'awa', type: 'patient' },
    target: { id: 'o1', type: 'order' },
  })
  return await billing.checkout.get({ sessionId })
}

describe('public files', () => {
  it('are returned as full addresses and served without a caller', async () => {
    const billing = await start()
    const { brand, options } = await view(billing)

    expect(brand?.logo).toMatch(ADDRESS)
    expect(options[0]?.logo).toContain('/api/finance/public/uba.')

    const response = await billing.$handler(new Request(brand?.logo ?? ''), { caller: null })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/svg+xml')
    expect(response.headers.get('cache-control')).toContain('immutable')
    await expect(response.text()).resolves.toContain('<svg')
  })

  it('are listed, and each listed address answers', async () => {
    const billing = await start('/api/billing')
    const paths = billing.$registry.publicPaths

    expect(paths.length).toBeGreaterThan(1)
    for (const path of paths) {
      // biome-ignore lint/performance/noAwaitInLoops: une adresse à la fois
      const response = await billing.$handler(new Request(`${SITE}${path}`), { caller: null })
      expect(response.status).toBe(200)
    }
  })

  it('answer nothing else under their prefix', async () => {
    const billing = await start()
    const response = await billing.$handler(new Request(`${SITE}/api/finance/public/none.png`), {
      caller: null,
    })

    expect(response.status).not.toBe(200)
  })

  it('refuse a file written as data, and a name that is not an image', async () => {
    await expect(async () => branding({ brand: { logo: 'data:x', name: 'A' } })).rejects.toThrow(
      'PUBLIC_FILE_INVALID',
    )
    expect(() => staticFile('secret.env', PNG)).toThrow('PUBLIC_FILE_INVALID')
  })
})
