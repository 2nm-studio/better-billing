/** Les règles des paiements : aucune base, aucune horloge. */
import { BillingError } from '../../../../core/index.js'
import type { PaymentStatus, ProviderDetails } from '../../contract/index.js'

export const OPEN: readonly PaymentStatus[] = ['initiated', 'processing']

/** Les changements de catégorie permis à une tentative ; `succeeded` et `failed` sont définitifs. */
const NEXT: Readonly<Record<PaymentStatus, readonly PaymentStatus[]>> = {
  failed: [],
  initiated: ['processing', 'succeeded', 'failed'],
  processing: ['succeeded', 'failed'],
  succeeded: [],
}

export type PaymentCode =
  | 'ATTEMPT_IN_PROGRESS'
  | 'ATTEMPT_UNKNOWN'
  | 'CURRENCY_REFUSED'
  | 'REFERENCE_USED'
  | 'STATE_UNKNOWN'
  | 'TRANSITION_REFUSED'

export const refusal = (code: PaymentCode, detail: string): BillingError =>
  new BillingError(code, `${code}: ${detail}`)

export const categoryOf = (details: ProviderDetails, providerStatus: string): PaymentStatus => {
  const category = Object.hasOwn(details.states, providerStatus)
    ? details.states[providerStatus]
    : undefined
  if (!category) {
    throw refusal('STATE_UNKNOWN', providerStatus)
  }
  return category
}

/** Dans une même catégorie, le prestataire passe librement, sauf s'il a décidé. */
export const assertMove = (from: PaymentStatus, to: PaymentStatus): void => {
  const allowed = NEXT[from]
  if (!(allowed.includes(to) || (from === to && allowed.length > 0))) {
    throw refusal('TRANSITION_REFUSED', `${from} to ${to}`)
  }
}

export const assertStart = (status: PaymentStatus): void => {
  if (status === 'failed') {
    throw refusal('TRANSITION_REFUSED', 'an attempt cannot start failed')
  }
}

/** Ce que sait le prestataire, restreint par l'application : jamais élargi. */
export const assertCurrency = (
  { currencies, currencyPolicy }: ProviderDetails,
  currency: string,
): void => {
  const known = currencies === 'iso-4217' ? Intl.supportedValuesOf('currency') : currencies
  const listed = currencyPolicy.mode !== 'allow-all' && currencyPolicy.currencies.includes(currency)
  const allowed =
    currencyPolicy.mode === 'allow-all' || listed === (currencyPolicy.mode === 'allow')
  if (!(known.includes(currency) && allowed)) {
    throw refusal('CURRENCY_REFUSED', currency)
  }
}

/** Une tentative qui échoue laisse le paiement ouvert. */
export const paymentStatusAfter = (attempt: PaymentStatus): PaymentStatus =>
  attempt === 'failed' ? 'initiated' : attempt

interface Deal {
  readonly amountMinor: number
  readonly currency: string
  readonly payerId: string
  readonly payerType: string
}

/** Le même règlement : un nouvel essai le rejoint au lieu d'en ouvrir un autre. */
export const sameDeal = (
  payment: Deal,
  asked: { amountMinor: number; currency: string; payer: { id: string; type: string } },
): boolean =>
  payment.amountMinor === asked.amountMinor &&
  payment.currency === asked.currency &&
  payment.payerId === asked.payer.id &&
  payment.payerType === asked.payer.type
