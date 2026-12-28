/** L'engagement réglé en plusieurs échéances : son découpage et son état. */
import type { Sold } from './domain/money.js'
import { priceFor } from './domain/money.js'
import { refusal } from './errors.js'
import type { SubscriptionRow, VersionRow } from './views.js'

/** Le reste de la division va sur la première des échéances à venir. */
const part = (total: number, left: number): number => Math.floor(total / left) + (total % left)

export interface Commitment {
  readonly creditMinor: number
  readonly of: number
  readonly paid: number
  readonly paidMinor: number
  readonly totalMinor: number
}

/** La prochaine échéance : ce qui reste, partagé ; le crédit éteint les premières. */
export const slice = (
  { creditMinor, of, paid, paidMinor, totalMinor }: Commitment,
  duration: number,
  discountMinor = 0,
) => {
  const due = part(totalMinor - paidMinor, of - paid)
  const credit = Math.min(Math.max(0, creditMinor - paidMinor), due)
  return {
    amountMinor: due - credit,
    commitmentCreditMinor: of > 1 ? creditMinor : null,
    commitmentTotalMinor: of > 1 ? totalMinor : null,
    creditMinor: credit,
    discountMinor: part(discountMinor, of),
    duration,
    installmentCount: of > 1 ? of : null,
    installmentIndex: of > 1 ? paid + 1 : null,
  }
}

/** La première échéance d'une durée entière. */
export const firstOf = (
  version: VersionRow,
  quantity: number,
  sold: Sold,
  of: number,
  creditMinor = 0,
) => {
  const { discountMinor, totalMinor } = priceFor(version, quantity, sold)
  const credit = Math.min(creditMinor, totalMinor)
  const terms = { creditMinor: credit, of, paid: 0, paidMinor: 0, totalMinor }
  return slice(terms, sold.count, discountMinor)
}

/** Le nombre d'échéances demandé, ou le seul en vente, ou une. */
export const installmentsSold = (sold: Sold, wanted?: number): number => {
  const offered = sold.installments
  const [only] = offered
  const count = wanted ?? (offered.length === 1 && only ? only : 1)
  if (!offered.includes(count)) {
    throw refusal('INSTALLMENTS_NOT_SOLD', `${count}`)
  }
  return count
}

/** Des échéances restent à payer. */
export const committed = ({
  commitmentPaid,
  commitmentTotalMinor,
  installments,
}: SubscriptionRow): boolean =>
  commitmentTotalMinor !== null && (commitmentPaid ?? 0) < (installments ?? 1)

export const NO_COMMITMENT = {
  commitmentCreditMinor: null,
  commitmentPaid: null,
  commitmentPaidMinor: null,
  commitmentTotalMinor: null,
} as const

export const NOTHING_SCHEDULED = {
  nextDuration: null,
  nextInstallments: null,
  nextVersionId: null,
} as const

export const commitmentView = ({
  commitmentPaid,
  commitmentPaidMinor,
  commitmentTotalMinor,
  installments,
}: SubscriptionRow) =>
  commitmentTotalMinor === null
    ? null
    : {
        of: installments ?? 1,
        paid: commitmentPaid ?? 0,
        paidMinor: commitmentPaidMinor ?? 0,
        remainingMinor: commitmentTotalMinor - (commitmentPaidMinor ?? 0),
      }
