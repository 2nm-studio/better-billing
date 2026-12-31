/** Un montant imposé s'affiche ; il ne se saisit que s'il est libre. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { SessionView } from '../src/plugins/checkout-portal/contract/index.js'
import { Options } from '../src/plugins/checkout-portal/react/options.js'

const view: SessionView = {
  amountMinor: 5500,
  brand: null,
  currency: 'XAF',
  dueMinor: 5500,
  expiresAt: '2027-01-22T08:00:00.000Z',
  invoice: null,
  nextMinor: 5500,
  options: [
    {
      family: 'bank',
      fields: [],
      instructions: null,
      label: 'Virement',
      method: 'wire',
      provider: 'manual',
    },
  ],
  paidMinor: 0,
  partial: null,
  payableMinor: 5500,
  payments: [],
  pendingMinor: 0,
  returnUrl: null,
  state: 'open',
}

const form = (shown: SessionView): string =>
  renderToStaticMarkup(
    createElement(Options, { onPay: () => undefined, pending: false, view: shown }),
  ).replace(/\s/gu, ' ')

describe('the amount to pay', () => {
  it('is only shown when the payer cannot change it', () => {
    expect(form(view)).not.toContain('type="number"')
    expect(form(view)).toContain('<strong>5 500 FCFA</strong>')
  })

  it('is typed when the payer chooses it', () => {
    expect(form({ ...view, partial: { mode: 'free' } })).toContain('type="number"')
  })
})
