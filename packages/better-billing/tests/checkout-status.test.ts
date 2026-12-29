/** La page dit ce qui est en vérification, même venu d'un autre lien. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { SessionView } from '../src/plugins/checkout-portal/contract/index.js'
import { Status } from '../src/plugins/checkout-portal/react/status.js'

const view: SessionView = {
  amountMinor: 5500,
  brand: null,
  currency: 'XAF',
  dueMinor: 5500,
  expiresAt: '2027-01-22T08:00:00.000Z',
  invoice: null,
  nextMinor: 0,
  options: [],
  paidMinor: 0,
  partial: null,
  payableMinor: 0,
  payments: [],
  pendingMinor: 5500,
  returnUrl: null,
  state: 'processing',
}

describe('the waiting screen', () => {
  it('announces the money being checked, even sent through another link', () => {
    const page = renderToStaticMarkup(
      createElement(Status, { merchant: 'Clinique', state: 'processing', view }),
    )

    expect(page.replace(/\s/gu, ' ')).toContain('5 500 FCFA en attente de confirmation')
  })
})
