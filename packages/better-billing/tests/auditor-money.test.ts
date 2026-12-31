/** Les actions qui touchent à l'argent, dans tous les plugins fournis. */
import { describe, expect, it } from 'vitest'
import { auditor } from '../src/plugins/auditor/index.js'
import { pay } from '../src/plugins/checkout-portal/contract/index.js'
import { claimOverage } from '../src/plugins/entitlements/contract/index.js'
import * as invoicing from '../src/plugins/invoicing/contract/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import * as subscriptions from '../src/plugins/subscriptions/contract/index.js'
import { testBilling } from './kit/index.js'

const moneyOf = (pieces: object): string[] =>
  Object.values(pieces)
    .filter((piece) => piece?.effect === 'money')
    .map((piece) => `${piece.plugin}.${piece.name}`)
    .sort()

describe('money actions', () => {
  it('are declared by the contracts of the official plugins', () => {
    expect(moneyOf(invoicing)).toEqual(
      [
        'convertQuote',
        'issue',
        'issueCreditNote',
        'issueDebitNote',
        'recordAdvance',
        'recordPayment',
        'recordRefund',
        'replace',
        'void',
      ].map((name) => `invoicing.${name}`),
    )
    expect(moneyOf(subscriptions)).toEqual(
      [
        'acceptOffer',
        'activatePeriod',
        'addSeats',
        'cancel',
        'changePlan',
        'endCommitment',
        'removeSeats',
        'renew',
        'scheduleChange',
        'subscribe',
      ].map((name) => `subscriptions.${name}`),
    )
    expect(pay.effect).toBe('money')
    expect(claimOverage.effect).toBe('money')
  })

  it('are recorded as such for the functions of a payment provider', async () => {
    const { billing, close } = await testBilling({
      plugins: [payments({ providers: [manualProvider()] }), auditor()],
    })
    await billing.payments.manual.record({
      amountMinor: 500,
      currency: 'XAF',
      payer: { id: 'awa', type: 'user' },
      target: { id: 'inv-1', type: 'invoice' },
    })

    await expect(
      billing.auditor.list({ operation: 'payments.manual.record' }),
    ).resolves.toMatchObject([{ effect: 'money' }])
    await close()
  })
})
