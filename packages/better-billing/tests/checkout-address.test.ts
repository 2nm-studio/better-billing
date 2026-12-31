/** L'adresse de la page de paiement : `publicUrl`, puis `page`, puis le jeton (BB-44). */
import { afterAll, describe, expect, it } from 'vitest'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { openOrder, orderPayable } from './checkout-fixtures.js'
import { testBilling } from './kit/index.js'

const closers: (() => Promise<void>)[] = []
afterAll(async () => {
  await Promise.all(closers.map((close) => close()))
})

const linkOf = async (publicUrl: string | undefined, own?: string): Promise<string> => {
  const kit = await testBilling({
    authorize: () => true,
    publicUrl,
    plugins: [
      payments({ providers: [manualProvider()] }),
      checkoutPortal({ page: '/paiement', payables: { order: orderPayable }, publicUrl: own }),
    ],
  })
  closers.push(kit.close)
  const session = await openOrder(kit.billing, {
    amountMinor: 5000,
    currency: 'XAF',
    payer: { id: 'awa', type: 'user' },
    target: { id: 'order-1', type: 'order' },
  })
  return session.url.replace(session.token, '{token}')
}

describe('the payment link', () => {
  it('starts from the publicUrl of createBilling', async () => {
    await expect(linkOf('https://clinique.example/')).resolves.toBe(
      'https://clinique.example/paiement/{token}',
    )
  })

  it('takes the domain of checkout when the page is elsewhere', async () => {
    await expect(linkOf('https://clinique.example', 'https://pay.example')).resolves.toBe(
      'https://pay.example/paiement/{token}',
    )
  })

  it('is refused without any publicUrl', async () => {
    await expect(linkOf(undefined)).rejects.toMatchObject({ code: 'PUBLIC_URL_MISSING' })
  })
})
