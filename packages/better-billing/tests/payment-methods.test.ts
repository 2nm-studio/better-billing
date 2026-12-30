/** La liste des moyens configurés, sans montant ni devise (BB-66). */
import { afterEach, describe, expect, it } from 'vitest'
import { notchPayProvider } from '../../notchpay/src/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { bankTransfer, manualProvider } from '../src/plugins/payments/manual/index.js'
import { testBilling } from './kit/index.js'

const uba = { account: '123', bank: 'UBA', country: 'CM', currencies: ['XAF'], holder: 'Clinique' }

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const listed = async (providers: Parameters<typeof payments>[0]['providers']) => {
  const kit = await testBilling({ plugins: [payments({ providers })] })
  closers.push(kit.close)
  return await kit.billing.payments.listMethods({})
}

describe('every way of paying that is set up', () => {
  it('names each method with its currencies and limits', async () => {
    const methods = await listed([
      notchPayProvider({ publicKey: 'pk_test_1' }),
      manualProvider({ methods: [bankTransfer(uba)] }),
    ])

    expect(methods).toMatchObject([
      {
        currencies: ['XAF'],
        family: 'mobile_money',
        label: 'Orange Money',
        maxMinor: 5_000_000,
        method: 'orange_money_cm',
        minMinor: 100,
        provider: 'notchpay',
      },
      { label: 'MTN MoMo', method: 'mtn_momo_cm', provider: 'notchpay' },
      { country: 'CM', currencies: ['XAF'], family: 'bank', provider: 'manual' },
    ])
    expect(methods[0]?.logo).toContain('/public/')
  })

  it('leaves out a desk that offers the payer nothing', async () => {
    await expect(
      listed([manualProvider({ checkout: false, id: 'counter' })]),
    ).resolves.toStrictEqual([])
  })

  it('says every currency is accepted when nothing restricts it', async () => {
    const [transfer] = await listed([manualProvider()])

    expect(transfer).toMatchObject({ currencies: null, method: 'bank_transfer' })
  })
})
