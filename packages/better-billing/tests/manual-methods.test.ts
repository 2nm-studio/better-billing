/** Les moyens déclarés du prestataire manuel : un bouton par moyen, des consignes à gabarit. */
import { afterEach, describe, expect, it } from 'vitest'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { flagOf } from '../src/plugins/checkout-portal/react/phone.js'
import { categoryIcons } from '../src/plugins/payments/contract/index.js'
import { payments } from '../src/plugins/payments/index.js'
import type { ManualMethod } from '../src/plugins/payments/manual/index.js'
import {
  bankTransfer,
  manualProvider,
  mobileMoneyTransfer,
} from '../src/plugins/payments/manual/index.js'
import { openOrder, orderPayable } from './checkout-fixtures.js'
import { testBilling } from './kit/index.js'

const BANK_TEXT = /25\s000\sFCFA.*Clinique.*UBA.*123/su
const MOMO_TEXT = /MTN MoMo.*670000000/su
const UNKNOWN_PLACEHOLDER = /compte/u
const UNKNOWN_COUNTRY = /XY/u
const UNKNOWN_CURRENCY = /XXY/u
const SAME_METHOD = /bank_transfer_uba_cm/u
const PROPOSED = /25\s000\sFCFA/u
const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const uba = { account: '123', bank: 'UBA', country: 'CM', currencies: ['XAF'], holder: 'Clinique' }
const momo = {
  country: 'CM',
  currencies: ['XAF'],
  holder: 'Clinique',
  operator: 'MTN MoMo',
  phone: '670000000',
}

const session = async (methods: readonly ManualMethod[], currency = 'XAF') => {
  const kit = await testBilling({
    plugins: [
      payments({ providers: [manualProvider({ methods })] }),
      checkoutPortal({
        page: '/pay',
        payables: { order: orderPayable },
        publicUrl: 'https://clinique.example',
      }),
    ],
  })
  closers.push(kit.close)
  const { sessionId } = await openOrder(kit.billing, {
    amountMinor: 25_000,
    currency,
    payer: { id: 'awa', type: 'patient' },
    target: { id: 'order-7', type: 'order' },
  })
  return { billing: kit.billing, sessionId }
}

const optionsOf = async (methods: readonly ManualMethod[], currency?: string) => {
  const { billing, sessionId } = await session(methods, currency)
  const view = await billing.checkout.get({ sessionId })
  return view.options
}

describe('the flag of the dialling code', () => {
  it('comes from the ISO country code', () => {
    expect(flagOf('cm')).toBe('🇨🇲')
  })
})

describe('declared manual methods', () => {
  it('shows one button per method, with its category and instructions', async () => {
    const options = await optionsOf([bankTransfer(uba), mobileMoneyTransfer(momo)])

    expect(options).toMatchObject([
      {
        family: 'bank',
        fields: [{ name: 'reference' }],
        label: 'Virement UBA',
        method: 'bank_transfer_uba_cm',
        provider: 'manual',
      },
      { family: 'mobile_money', label: 'MTN MoMo', method: 'mobile_money_mtn_momo_cm' },
    ])
    expect(options[0]?.instructions?.value).toMatch(BANK_TEXT)
    expect(options[1]?.instructions?.value).toMatch(MOMO_TEXT)
  })

  it('carries the logo of a method to its button, and draws one icon per category', async () => {
    const [option] = await optionsOf([bankTransfer({ ...uba, logo: '/uba.png' })])

    expect(option?.logo).toBe('/uba.png')
    expect(Object.keys(categoryIcons).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
      'bank',
      'card',
      'cash',
      'mobile_money',
    ])
  })

  it('writes the amount the page proposes, even when a smaller part is allowed', async () => {
    const { billing } = await session([bankTransfer(uba)])
    const { sessionId } = await openOrder(billing, {
      amountMinor: 25_000,
      currency: 'XAF',
      partial: { minimumMinor: 10_000, mode: 'free' },
      payer: { id: 'awa', type: 'patient' },
      target: { id: 'order-8', type: 'order' },
    })
    const view = await billing.checkout.get({ sessionId })

    expect(view.options[0]?.instructions?.value).toMatch(PROPOSED)
  })

  it('takes a payment on a declared method', async () => {
    const { billing, sessionId } = await session([mobileMoneyTransfer(momo)])

    await billing.checkout.pay({
      amountMinor: 25_000,
      fields: { reference: 'MP-1' },
      method: 'mobile_money_mtn_momo_cm',
      provider: 'manual',
      sessionId,
    })

    await expect(billing.checkout.get({ sessionId })).resolves.toMatchObject({
      state: 'processing',
    })
  })

  it('hides a method that does not take the currency', async () => {
    const euros = bankTransfer({ ...uba, currencies: ['EUR'], method: 'uba_eur' })
    const options = await optionsOf([bankTransfer(uba), euros], 'EUR')

    expect(options).toMatchObject([{ method: 'uba_eur' }])
  })

  it('uses the given template and escapes what it fills in HTML', async () => {
    const [option] = await optionsOf([
      bankTransfer({
        ...uba,
        holder: 'A & <B>',
        instructions: { format: 'html', value: '<b>{{holder}}</b> {{account}}' },
      }),
    ])

    expect(option?.instructions).toStrictEqual({
      format: 'html',
      value: '<b>A &amp; &lt;B&gt;</b> 123',
    })
  })

  it('refuses at startup what could only fail in front of the payer', () => {
    const template = { format: 'text' as const, value: '{{compte}}' }

    expect(() => bankTransfer({ ...uba, instructions: template })).toThrow(UNKNOWN_PLACEHOLDER)
    expect(() => bankTransfer({ ...uba, country: 'XY' })).toThrow(UNKNOWN_COUNTRY)
    expect(() => bankTransfer({ ...uba, currencies: ['XXY'] })).toThrow(UNKNOWN_CURRENCY)
    expect(() => manualProvider({ methods: [bankTransfer(uba), bankTransfer(uba)] })).toThrow(
      SAME_METHOD,
    )
  })
})
