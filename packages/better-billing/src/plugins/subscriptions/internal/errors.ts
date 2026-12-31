import { BillingError } from '../../../core/index.js'

export type SubscriptionCode =
  | 'CURRENCY_MISMATCH'
  | 'CURRENCY_UNKNOWN'
  | 'DURATION_IN_USE'
  | 'DURATION_NOT_SOLD'
  | 'COMMITMENT_RUNNING'
  | 'INSTALLMENTS_NOT_SOLD'
  | 'FALLBACK_NOT_ALLOWED'
  | 'OFFER_EXPIRED'
  | 'OFFER_NOT_FOUND'
  | 'OFFER_NOT_OPEN'
  | 'PERIOD_ALREADY_DUE'
  | 'PERIOD_NOT_DUE'
  | 'PERIOD_NOT_FOUND'
  | 'PLAN_NOT_AVAILABLE'
  | 'PLAN_NOT_FOUND'
  | 'QUANTITY_NOT_SUPPORTED'
  | 'SUBSCRIPTION_CANCELLED'
  | 'SUBSCRIPTION_IN_TRIAL'
  | 'SUBSCRIPTION_NOT_ACTIVE'
  | 'SUBSCRIPTION_NOT_FOUND'
  | 'TRIAL_ENDS'
  | 'VALUE_INVALID'

export const refusal = (code: SubscriptionCode, detail: string): BillingError =>
  new BillingError(code, `${code}: ${detail}`)
