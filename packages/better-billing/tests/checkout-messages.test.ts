/** Le payeur lit une phrase, jamais un code technique (BB-46). */
import { describe, expect, it } from 'vitest'
import { messageOf } from '../src/plugins/checkout-portal/react/messages.js'

const refusal = (code: string) => Object.assign(new Error(`${code}: notchpay`), { code })
const TECHNICAL = /[A-Z]{3,}_|notchpay/u
const WORDS_0 = /autre moyen/u
const WORDS_1 = /Réessayez/u
const WORDS_2 = /refusé/u
const WORDS_3 = /n'accepte plus/u
const WORDS_4 = /montant/u
const WORDS_5 = /référence/u
const WORDS_6 = /déjà en cours/u

describe('the refusals shown to a payer', () => {
  it.each([
    ['PROVIDER_MISCONFIGURED', WORDS_0],
    ['PROVIDER_BUSY', WORDS_1],
    ['PAYMENT_REFUSED', WORDS_2],
    ['SESSION_CLOSED', WORDS_3],
    ['AMOUNT_REFUSED', WORDS_4],
    ['REFERENCE_USED', WORDS_5],
    ['ATTEMPT_IN_PROGRESS', WORDS_6],
    ['SOMETHING_NEW', WORDS_1],
  ])('says %s in plain words', (code, words) => {
    const message = messageOf(refusal(code))

    expect(message).toMatch(words)
    expect(message).not.toMatch(TECHNICAL)
  })

  it('hides a network failure too', () => {
    expect(messageOf(new TypeError('Failed to fetch'))).toMatch(WORDS_1)
  })
})
