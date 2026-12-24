/** La seule table du portail : l'état du paiement reste dans `payments`. */
import { field } from '../../../core/index.js'
import { checkoutApi, partialPayment } from '../contract/index.js'

export const sessions = checkoutApi.table('billing_checkout_sessions', {
  amountMinor: field.bigint(),
  cancelledAt: field.timestamp().optional(),
  createdAt: field.timestamp(),
  currency: field.string(),
  expiresAt: field.timestamp(),
  id: field.id(),
  partial: field.json(partialPayment).optional(),
  payerId: field.string(),
  payerType: field.string(),
  returnUrl: field.string().optional(),
  targetId: field.string(),
  targetType: field.string(),
  /** L'empreinte seule : une base lue ne donne aucun lien utilisable. */
  tokenHash: field.string({ unique: true }),
})
