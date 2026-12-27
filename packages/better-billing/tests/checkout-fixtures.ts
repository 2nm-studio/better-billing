/** Des commandes dont chaque test fixe le prix, puis une session sur l'une d'elles. */
import type { PartialPayment, PayableType } from '../src/plugins/checkout-portal/index.js'

interface Ref {
  readonly id: string
  readonly type: string
}

interface Order {
  readonly amountMinor: number
  readonly currency: string
  readonly payer: Ref
}

const orders = new Map<string, Order>()

export const orderPayable: PayableType = {
  label: { fr: 'Commande' },
  get: (id) => orders.get(id),
}

interface Hosting<Target> {
  readonly checkout: {
    readonly createHostedSession: (input: {
      readonly expiresInDays?: number
      readonly partial?: PartialPayment
      readonly target: Target
    }) => Promise<{ readonly sessionId: string; readonly url: string }>
  }
}

export const openOrder = async (
  billing: Hosting<{ id: string; type: 'invoice' | 'order' }>,
  {
    amountMinor,
    currency,
    payer,
    target,
    ...rules
  }: Order & {
    readonly expiresInDays?: number
    readonly partial?: PartialPayment
    readonly target: Ref
  },
) => {
  orders.set(target.id, { amountMinor, currency, payer })
  const { sessionId, url } = await billing.checkout.createHostedSession({
    ...rules,
    target: { id: target.id, type: 'order' },
  })
  return { sessionId, token: url.slice(url.lastIndexOf('/') + 1), url }
}
