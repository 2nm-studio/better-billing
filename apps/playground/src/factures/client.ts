// Le navigateur : le client de Billing pour ce qu'il a le droit d'appeler, et les routes de
// l'application pour le reste.
import { createBillingClient } from '@2nm-studio/better-billing/client'
import type { billing as Billing } from '../server/billing.js'
import type { Input } from '../server/factures.js'
import { api } from './api.gen.js'

export const billingClient = createBillingClient<typeof Billing>({
  api,
  publicUrl: location.origin,
})

export interface Done {
  readonly customer?: string
  readonly invoiceId?: string
  readonly key?: string
  readonly message: string
  readonly note?: { id: string; number: string; type: 'credit-note' | 'debit-note' }
  readonly quoteId?: string
  readonly sessionId?: string
  readonly url?: string
}

/** Un refus métier, tel que le serveur le dit. */
export class Refused extends Error {
  override readonly name = 'Refused'
}

export const act = async (name: string, input: Input = {}): Promise<Done> => {
  const response = await fetch(`/app/do/${name}`, {
    body: JSON.stringify(input),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
  const body = await response.json()
  if (!response.ok) {
    throw new Refused(`${body.code} : ${body.message}`)
  }
  return body
}

export const read = async <Value>(path: string): Promise<Value> => {
  const response = await fetch(path)
  return await response.json()
}
