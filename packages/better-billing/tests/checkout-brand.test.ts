/** La marque de la page de paiement : résolue par l'application (BB-26). */
import { afterEach, describe, expect, it } from 'vitest'
import type { BrandingOptions } from '../src/plugins/branding/index.js'
import { branding } from '../src/plugins/branding/index.js'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { themeOf } from '../src/plugins/checkout-portal/react/theme.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { openOrder, orderPayable } from './checkout-fixtures.js'
import { testBilling } from './kit/index.js'

const HEX = /^#[0-9a-f]{6}$/u
const awa = { id: 'awa', type: 'patient' }
const order = { id: 'order-7', type: 'order' }

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const viewWith = async (brand?: BrandingOptions['brand']) => {
  const kit = await testBilling({
    plugins: [
      payments({ providers: [manualProvider()] }),
      checkoutPortal({
        page: '/pay',
        payables: { order: orderPayable },
        publicUrl: 'https://clinique.example',
      }),
      ...(brand ? [branding({ brand })] : []),
    ],
  })
  closers.push(kit.close)
  const { token } = await openOrder(kit.billing, {
    amountMinor: 30_000,
    currency: 'XAF',
    payer: awa,
    target: order,
  })
  const found = await kit.billing.checkout.resolve({ token })
  const sessionId = found?.sessionId ?? ''
  return await kit.billing.checkout.get({ sessionId })
}

describe('the brand of the payment page', () => {
  it('is asked at run time, for this payer and this target', async () => {
    const view = await viewWith(async ({ payer, target }) => ({
      name: `${target?.id} pour ${payer?.id}`,
      primary: '#4338ca',
    }))

    expect(view.brand).toStrictEqual({
      name: 'order-7 pour awa',
      primary: '#4338ca',
      // Calculée, toujours la même.
      secondary: expect.stringMatching(HEX),
    })
    expect(view.brand?.secondary).not.toBe('#4338ca')
  })

  it('is absent when the application declares none', async () => {
    await expect(viewWith()).resolves.toMatchObject({ brand: null })
  })

  it('refuses a colour that is not hexadecimal', async () => {
    await expect(viewWith(() => ({ name: 'A', primary: 'red;}' }))).rejects.toThrow('primary')
  })
})

describe('the colours of the page', () => {
  it('derives the second colour from the first', () => {
    expect(themeOf({ name: 'A', primary: '#4338ca' })).toMatchObject({
      '--bb-on-accent': 'light-dark(#ffffff, #14141a)',
      '--bb-secondary': '#4338ca',
    })
  })

  it('keeps a second colour given, and writes dark text on a light first one', () => {
    expect(themeOf({ name: 'A', primary: '#ffd200', secondary: '#0a0' })).toMatchObject({
      '--bb-on-accent': 'light-dark(#14141a, #14141a)',
      '--bb-secondary': '#0a0',
    })
  })

  it('leaves the defaults alone without a colour', () => {
    expect(themeOf({ name: 'A' })).toStrictEqual({})
  })
})
